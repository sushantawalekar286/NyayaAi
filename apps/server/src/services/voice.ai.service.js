import axios from 'axios';
import FormData from 'form-data';
import { getServerDeploymentCorpus } from '../constants/legalCorpus.js';

const getInternalConfig = () => {
  const baseUrl = (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');
  const secret = process.env.AI_SERVICE_SECRET?.trim();
  if (!secret) {
    const error = new Error('Voice AI service authentication is not configured.');
    error.statusCode = 503;
    error.code = 'VOICE_AI_AUTH_NOT_CONFIGURED';
    throw error;
  }

  return {
    baseUrl,
    headers: {
      'Content-Type': 'application/json',
      'X-AI-Service-Secret': secret,
      'X-Legal-Corpus': getServerDeploymentCorpus(),
    },
  };
};

const postVoiceRequest = async (path, data, { signal, timeout = 10000 } = {}) => {
  const { baseUrl, headers } = getInternalConfig();
  try {
    const response = await axios.post(`${baseUrl}/api/v1/internal/voice${path}`, data, {
      headers,
      signal,
      timeout,
    });
    return response.data?.data;
  } catch (cause) {
    if (axios.isCancel(cause) || cause.code === 'ERR_CANCELED') {
      throw cause;
    }

    console.error(
      '[voice.ai.service] Error detail:',
      cause.response?.status,
      cause.response?.data || cause.message
    );
    const error = new Error(
      cause.code === 'ECONNABORTED'
        ? 'Voice AI service request timed out.'
        : cause.response?.status === 403
          ? 'Voice AI service rejected the internal request.'
          : 'Voice AI service is unavailable.'
    );
    error.statusCode = cause.code === 'ECONNABORTED' ? 504 : 502;
    error.code = cause.code === 'ECONNABORTED' ? 'VOICE_AI_TIMEOUT' : 'VOICE_AI_UNAVAILABLE';
    throw error;
  }
};

export const issueVoiceSessionToken = ({ sessionId, userId, caseId }) =>
  postVoiceRequest(
    `/sessions/${encodeURIComponent(sessionId)}/token`,
    { user_id: userId, case_id: caseId || null },
    { timeout: 10000 }
  );

export const processVoiceTurn = ({
  sessionId,
  userId,
  caseId,
  language,
  transcript,
  history = [],
  signal,
}) =>
  postVoiceRequest(
    `/sessions/${encodeURIComponent(sessionId)}/turns`,
    {
      user_id: userId,
      case_id: caseId || null,
      language,
      transcript,
      history,
    },
    { signal, timeout: 155000 }
  );

/**
 * Open a streaming SSE connection to FastAPI for incremental voice clause generation.
 */
export const streamVoiceTurn = async ({
  sessionId,
  userId,
  caseId,
  language,
  transcript,
  history = [],
  signal,
}) => {
  const { baseUrl, headers } = getInternalConfig();
  try {
    const response = await axios.post(
      `${baseUrl}/api/v1/internal/voice/sessions/${encodeURIComponent(sessionId)}/turns/stream`,
      {
        user_id: userId,
        case_id: caseId || null,
        language,
        transcript,
        history,
      },
      {
        headers: {
          ...headers,
          Accept: 'text/event-stream',
        },
        responseType: 'stream',
        signal,
        timeout: 155000,
      }
    );
    return response.data;
  } catch (cause) {
    if (axios.isCancel(cause) || cause.code === 'ERR_CANCELED') {
      throw cause;
    }
    console.error(
      '[voice.ai.service] Stream error detail:',
      cause.response?.status,
      cause.message
    );
    const error = new Error(
      cause.code === 'ECONNABORTED'
        ? 'Voice AI stream timed out.'
        : cause.response?.status === 403
          ? 'Voice AI service rejected the internal request.'
          : 'Voice AI streaming service is unavailable.'
    );
    error.statusCode = cause.code === 'ECONNABORTED' ? 504 : 502;
    error.code = cause.code === 'ECONNABORTED' ? 'VOICE_AI_TIMEOUT' : 'VOICE_AI_UNAVAILABLE';
    throw error;
  }
};

export const interruptVoiceGeneration = (sessionId) =>
  postVoiceRequest(
    `/sessions/${encodeURIComponent(sessionId)}/interrupt`,
    {},
    { timeout: 5000 }
  );

export const endVoiceGeneration = (sessionId) =>
  postVoiceRequest(
    `/sessions/${encodeURIComponent(sessionId)}/end`,
    {},
    { timeout: 5000 }
  );

/**
 * Forward audio bytes to the FastAPI local Whisper STT endpoint.
 * Uses multipart/form-data since the payload is binary audio.
 */
export const transcribeAudio = async ({ audioBuffer, mimeType, language = 'English', signal }) => {
  const { baseUrl, headers: baseHeaders } = getInternalConfig();
  const secret = baseHeaders['X-AI-Service-Secret'];

  const form = new FormData();
  const ext = mimeType?.includes('ogg') ? '.ogg' : mimeType?.includes('wav') ? '.wav' : '.webm';
  form.append('audio', audioBuffer, {
    filename: `recording${ext}`,
    contentType: mimeType || 'audio/webm',
  });
  form.append('language', language);

  try {
    const response = await axios.post(
      `${baseUrl}/api/v1/internal/voice/transcribe`,
      form,
      {
        headers: {
          ...form.getHeaders(),
          'X-AI-Service-Secret': secret,
        },
        signal,
        timeout: 65000,
        maxContentLength: 30 * 1024 * 1024,
        maxBodyLength: 30 * 1024 * 1024,
      }
    );
    return response.data?.data;
  } catch (cause) {
    if (axios.isCancel(cause) || cause.code === 'ERR_CANCELED') throw cause;
    console.error(
      '[voice.ai.service] Error detail:',
      cause.response?.status,
      cause.response?.data || cause.message
    );
    const error = new Error(
      cause.code === 'ECONNABORTED'
        ? 'STT transcription timed out.'
        : cause.response?.status === 503
          ? 'Local STT engine is not available.'
          : cause.response?.status === 413
            ? 'Audio file too large.'
            : 'STT service is unavailable.'
    );
    error.statusCode = cause.response?.status || 502;
    error.code = 'STT_UNAVAILABLE';
    throw error;
  }
};
