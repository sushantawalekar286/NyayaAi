import crypto from 'crypto';
import WebSocket, { WebSocketServer } from 'ws';
import User from '../models/User.js';
import VoiceSession from '../models/VoiceSession.js';
import { verifyAccessToken } from '../utils/jwt.util.js';

const ALLOWED_ROLES = new Set(['Citizen', 'Law Student', 'Lawyer', 'Admin']);

const rejectUpgrade = (socket, statusCode, message) => {
  try {
    socket.write(
      `HTTP/1.1 ${statusCode} ${message}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${message}`
    );
  } catch {
    // ignore write errors on closing socket
  }
  socket.destroy();
};

/**
 * Attach authenticated bidirectional PCM WebSocket proxy on the HTTP server:
 *   Browser WS (/api/v1/voice/ws/:sessionId)
 *     <-> Node.js Auth/RBAC/Session Gateway
 *     <-> Python FastAPI (/api/v1/internal voice WS)
 *
 * Ensures API keys and AI_SERVICE_SECRET never reach the browser, prevents
 * duplicate active sockets per sessionId, and persists live turns to MongoDB.
 */
export function attachVoiceWebSocketGateway(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  const activeClientSockets = new Map();

  server.on('upgrade', async (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', 'http://localhost');
      const match = reqUrl.pathname.match(/^\/api\/v1\/voice\/ws\/(vs_[a-zA-Z0-9_-]+)$/);
      if (!match) {
        if (reqUrl.pathname.startsWith('/api/v1/voice/ws/')) {
          rejectUpgrade(socket, 400, 'Invalid Voice Session ID');
        }
        return;
      }

      const sessionId = match[1];
      const sessionToken = reqUrl.searchParams.get('sessionToken') || '';
      const queryToken = reqUrl.searchParams.get('accessToken') || '';
      const authHeader = request.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : queryToken.trim();

      if (!bearerToken || !sessionToken) {
        console.warn(`[VoiceWS] Upgrade rejected 401 for ${sessionId}: missing auth or sessionToken`);
        rejectUpgrade(socket, 401, 'Authentication and voice session token required');
        return;
      }

      const decoded = verifyAccessToken(bearerToken);
      if (!decoded?.userId) {
        console.warn(`[VoiceWS] Upgrade rejected 401 for ${sessionId}: invalid JWT`);
        rejectUpgrade(socket, 401, 'Invalid or expired access token');
        return;
      }

      const user = await User.findById(decoded.userId).lean();
      if (!user || !user.isActive || !ALLOWED_ROLES.has(user.role)) {
        console.warn(`[VoiceWS] Upgrade rejected 403 for ${sessionId}: unauthorized user/role`);
        rejectUpgrade(socket, 403, 'User is not authorized for voice sessions');
        return;
      }

      const session = await VoiceSession.findOne({ sessionId, status: 'active' }).lean();
      if (!session) {
        console.warn(`[VoiceWS] Upgrade rejected 404 for ${sessionId}: active session not found`);
        rejectUpgrade(socket, 404, 'Active voice session not found');
        return;
      }

      const isOwner = session.userId.toString() === user._id.toString();
      if (!isOwner && user.role !== 'Admin') {
        console.warn(`[VoiceWS] Upgrade rejected 403 for ${sessionId}: session ownership mismatch`);
        rejectUpgrade(socket, 403, 'Forbidden voice session access');
        return;
      }

      const aiSecret = process.env.AI_SERVICE_SECRET?.trim();
      if (!aiSecret) {
        console.warn(`[VoiceWS] Upgrade rejected 503 for ${sessionId}: AI_SERVICE_SECRET missing`);
        rejectUpgrade(socket, 503, 'AI service authentication is not configured');
        return;
      }

      console.info(`[VoiceWS] Auth OK for session=${sessionId} role=${user.role}; upgrading browser WS`);

      wss.handleUpgrade(request, socket, head, (clientWs) => {
        console.info(`[VoiceWS] Browser WebSocket accepted for session=${sessionId}`);
        // Close any stale socket for the same session to avoid duplicate active AI sessions
        const existing = activeClientSockets.get(sessionId);
        if (existing && existing.readyState === WebSocket.OPEN) {
          try {
            existing.close(1000, 'Replaced by newer connection');
          } catch {
            // ignore
          }
        }
        activeClientSockets.set(sessionId, clientWs);

        const aiHttpBase = (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');
        const aiWsBase = aiHttpBase.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
        const upstreamPath = `/ws/internal/voice/${encodeURIComponent(sessionId)}`;
        const upstreamUrl =
          `${aiWsBase}${upstreamPath}` +
          `?token=${encodeURIComponent(sessionToken)}` +
          `&userId=${encodeURIComponent(session.userId.toString())}` +
          `&language=${encodeURIComponent(session.language || 'English')}`;

        console.info(`[VoiceWS] Connecting upstream FastAPI WS: ${aiWsBase}${upstreamPath}`);
        const upstreamWs = new WebSocket(upstreamUrl, {
          headers: {
            'X-AI-Service-Secret': aiSecret,
          },
        });

        const pendingFrames = [];
        let lastSavedUserText = '';
        let browserFrameCount = 0;
        let upstreamFrameCount = 0;
        let closed = false;

        const cleanup = (source = 'unknown', code = '', reason = '') => {
          if (closed) return;
          closed = true;
          console.info(
            `[VoiceWS] Closing session=${sessionId} source=${source} code=${code} reason=${reason || 'none'}`
          );
          if (activeClientSockets.get(sessionId) === clientWs) {
            activeClientSockets.delete(sessionId);
          }
          try {
            if (upstreamWs.readyState === WebSocket.OPEN || upstreamWs.readyState === WebSocket.CONNECTING) {
              upstreamWs.close();
            }
          } catch {
            // ignore
          }
          try {
            if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
              clientWs.close();
            }
          } catch {
            // ignore
          }
        };

        upstreamWs.on('open', () => {
          console.info(`[VoiceWS] Upstream FastAPI WS opened for session=${sessionId} (queued=${pendingFrames.length})`);
          // Send initial session language & prior turns from MongoDB so AI remembers across reconnects
          const priorHistory = (session.turns || []).slice(-10).map((t) => ({
            sender: t.role === 'assistant' ? 'assistant' : 'user',
            content: t.transcript,
          }));
          try {
            upstreamWs.send(
              JSON.stringify({
                event: 'init',
                language: session.language || 'English',
                history: priorHistory,
              })
            );
          } catch {
            // ignore
          }

          while (pendingFrames.length > 0 && upstreamWs.readyState === WebSocket.OPEN) {
            const { data, isBinary } = pendingFrames.shift();
            upstreamWs.send(data, { binary: isBinary });
          }
        });

        // Browser -> FastAPI (binary PCM + JSON control frames)
        clientWs.on('message', (data, isBinary) => {
          browserFrameCount += 1;
          const byteLen = Buffer.isBuffer(data) ? data.length : Buffer.byteLength(String(data));
          if (!isBinary || browserFrameCount === 1 || browserFrameCount % 250 === 0) {
            console.info(
              `[VoiceWS] Browser->Node session=${sessionId} frame=${browserFrameCount} type=${isBinary ? 'binary' : 'text'} bytes=${byteLen} upstreamState=${upstreamWs.readyState}`
            );
          }
          if (upstreamWs.readyState === WebSocket.OPEN) {
            upstreamWs.send(data, { binary: isBinary });
          } else if (upstreamWs.readyState === WebSocket.CONNECTING && pendingFrames.length < 64) {
            pendingFrames.push({ data, isBinary });
          }
        });

        // FastAPI -> Browser (JSON audio chunks, transcriptions, sources, state updates)
        upstreamWs.on('message', async (data, isBinary) => {
          upstreamFrameCount += 1;
          const byteLen = Buffer.isBuffer(data) ? data.length : Buffer.byteLength(String(data));
          let parsed = null;
          if (!isBinary) {
            try {
              parsed = JSON.parse(data.toString('utf8'));
            } catch {
              parsed = null;
            }
          }
          if (parsed && parsed.event !== 'audio_chunk' && parsed.event !== 'output_transcription' && parsed.event !== 'input_transcription') {
            console.info(
              `[VoiceWS] FastAPI->Node->Browser session=${sessionId} event=${parsed.event} bytes=${byteLen} clientState=${clientWs.readyState}`
            );
          }
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(data, { binary: isBinary });
          }

          if (isBinary || !parsed) return;

          try {
            if (parsed.event === 'input_transcription' && parsed.isFinal && parsed.text?.trim()) {
              const userText = parsed.text.trim();
              if (userText.toLowerCase() !== lastSavedUserText.toLowerCase()) {
                lastSavedUserText = userText;
                await VoiceSession.findOneAndUpdate(
                  { sessionId, status: 'active' },
                  {
                    $push: {
                      turns: {
                        turnId: crypto.randomUUID(),
                        role: 'user',
                        transcript: userText,
                        timestamp: new Date(),
                      },
                    },
                  }
                );
              }
            } else if (parsed.event === 'turn_complete' && parsed.transcript?.trim()) {
              const turnsToPush = [];
              const userText = parsed.userTranscript?.trim();
              if (userText && userText.toLowerCase() !== lastSavedUserText.toLowerCase()) {
                lastSavedUserText = userText;
                turnsToPush.push({
                  turnId: crypto.randomUUID(),
                  role: 'user',
                  transcript: userText,
                  timestamp: new Date(),
                });
              }
              turnsToPush.push({
                turnId: crypto.randomUUID(),
                role: 'assistant',
                transcript: parsed.transcript.trim(),
                sources: Array.isArray(parsed.sources) ? parsed.sources : [],
                timestamp: new Date(),
                latencyMs: parsed.latencyMetrics?.timeToFirstAudioMs || null,
              });
              lastSavedUserText = '';

              await VoiceSession.findOneAndUpdate(
                { sessionId, status: 'active' },
                {
                  $push: { turns: { $each: turnsToPush } },
                  ...(parsed.latencyMetrics
                    ? { $set: { latencyMetrics: parsed.latencyMetrics } }
                    : {}),
                }
              );
            }
          } catch (dbErr) {
            console.warn('[VoiceWS] Failed persisting real-time turn to MongoDB:', dbErr.message);
          }
        });

        upstreamWs.on('error', (err) => {
          console.warn(`[VoiceWS] Upstream AI WebSocket error session=${sessionId}:`, err.message);
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(
              JSON.stringify({
                event: 'error',
                code: 'VOICE_WS_UPSTREAM_ERROR',
                message: 'Lost connection to voice AI engine.',
              })
            );
          }
          cleanup('upstream_error');
        });

        upstreamWs.on('close', (code, reason) =>
          cleanup('upstream_close', code, reason?.toString?.('utf8') || '')
        );
        clientWs.on('close', (code, reason) =>
          cleanup('client_close', code, reason?.toString?.('utf8') || '')
        );
        clientWs.on('error', (err) => cleanup('client_error', '', err?.message || ''));
      });
    } catch (err) {
      console.error('[VoiceWS] Upgrade failed:', err.message);
      rejectUpgrade(socket, 500, 'Voice WebSocket setup error');
    }
  });

  return wss;
}
