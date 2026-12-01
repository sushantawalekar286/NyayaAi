// Language BCP-47 mapping and speech synthesis / VAD helpers

export const LANGUAGE_CODES = {
  English: 'en-IN',
  Hindi: 'hi-IN',
  Marathi: 'mr-IN',
  Bengali: 'bn-IN',
  Tamil: 'ta-IN',
  Telugu: 'te-IN',
  Gujarati: 'gu-IN',
};

export const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/ogg',
  'audio/mp4',
];

export function getSupportedMimeType() {
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') {
    return '';
  }
  for (const mime of PREFERRED_MIME_TYPES) {
    if (window.MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

/**
 * Compute normalized RMS amplitude [0..1] from AnalyserNode byte time-domain data.
 */
export function computeTimeDomainRms(timeDomainBytes) {
  if (!timeDomainBytes || timeDomainBytes.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < timeDomainBytes.length; i += 1) {
    const centered = (timeDomainBytes[i] - 128) / 128.0;
    sumSq += centered * centered;
  }
  return Math.sqrt(sumSq / timeDomainBytes.length);
}

/**
 * Strip markdown/citation clutter so SpeechSynthesis speaks naturally.
 */
export function sanitizeSpokenText(text) {
  if (!text) return '';
  return text
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[[^\]]+\]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Split longer text into natural sentence chunks for glitch-free SpeechSynthesis playback
 * (avoids Chromium's 15-second long-utterance cutoff).
 */
export function splitIntoSpeakableClauses(text) {
  const clean = sanitizeSpokenText(text);
  if (!clean) return [];
  const rawParts = clean.split(/(?<=[.!?])\s+/);
  const clauses = [];
  let current = '';

  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (!current) {
      current = trimmed;
    } else if (current.length + trimmed.length + 1 <= 190) {
      current = `${current} ${trimmed}`;
    } else {
      clauses.push(current);
      current = trimmed;
    }
  }
  if (current) clauses.push(current);
  return clauses.length ? clauses : [clean];
}

/**
 * Pick the most natural available SpeechSynthesis voice for the selected language.
 */
export function pickBestVoice(voices, langCode) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const prefix = (langCode || 'en-IN').slice(0, 2).toLowerCase();

  const exactMatches = voices.filter(
    (v) => v.lang && v.lang.toLowerCase() === (langCode || '').toLowerCase()
  );
  const prefixMatches = voices.filter(
    (v) => v.lang && v.lang.toLowerCase().startsWith(prefix)
  );
  const candidates = exactMatches.length ? exactMatches : prefixMatches;
  if (!candidates.length) return null;

  const preferredKeywords = ['natural', 'neural', 'google', 'neerja', 'prabhat', 'heera', 'aria', 'samantha'];
  for (const kw of preferredKeywords) {
    const found = candidates.find((v) => v.name?.toLowerCase().includes(kw));
    if (found) return found;
  }
  return candidates[0];
}
