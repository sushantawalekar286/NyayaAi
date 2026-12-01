// Real-Time PCM Audio Utilities for NyayaAI (modeled on Campus Media's audioUtils.js)

const PCM_WORKLET_CODE = `
class NyayaPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(2048);
    this._offset = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];
    for (let i = 0; i < channel.length; i++) {
      this._buffer[this._offset++] = channel[i];
      if (this._offset >= this._buffer.length) {
        this.port.postMessage(this._buffer.slice(0));
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('nyaya-pcm-capture', NyayaPcmCaptureProcessor);
`;

export function createPcmWorkletUrl() {
  const blob = new Blob([PCM_WORKLET_CODE], { type: 'application/javascript' });
  return URL.createObjectURL(blob);
}

export function base64ToUint8Array(base64) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export async function decodeAudioData(
  data,
  ctx,
  sampleRate = 24000,
  numChannels = 1
) {
  // Convert raw signed 16-bit LE PCM to Float32 [-1.0, 1.0]
  const usableByteLength = data.byteLength - (data.byteLength % 2);
  const dataInt16 = new Int16Array(data.buffer, data.byteOffset, usableByteLength / 2);
  const frameCount = Math.floor(dataInt16.length / numChannels);
  const buffer = ctx.createBuffer(numChannels, Math.max(1, frameCount), sampleRate);

  for (let channel = 0; channel < numChannels; channel += 1) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i += 1) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

/**
 * Genuine linear-interpolation resampler so hardware rates (e.g. 48 kHz / 44.1 kHz)
 * are properly resampled to 16,000 Hz mono rather than relabeled.
 */
export function resampleFloat32(inputFloat32, inputSampleRate, targetSampleRate = 16000) {
  if (!inputFloat32 || inputFloat32.length === 0) return new Float32Array(0);
  if (!inputSampleRate || inputSampleRate === targetSampleRate) return inputFloat32;

  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.round(inputFloat32.length / ratio));
  const output = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i += 1) {
    const srcIdx = i * ratio;
    const idx0 = Math.floor(srcIdx);
    const idx1 = Math.min(idx0 + 1, inputFloat32.length - 1);
    const frac = srcIdx - idx0;
    output[i] = inputFloat32[idx0] * (1 - frac) + inputFloat32[idx1] * frac;
  }
  return output;
}

export function float32ToInt16(float32Array) {
  const int16Array = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return int16Array;
}

export function computeFloat32Rms(float32Array) {
  if (!float32Array || float32Array.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < float32Array.length; i += 1) {
    sumSq += float32Array[i] * float32Array[i];
  }
  return Math.sqrt(sumSq / float32Array.length);
}
