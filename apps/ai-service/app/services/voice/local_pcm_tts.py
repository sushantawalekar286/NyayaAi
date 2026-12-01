"""
LocalPCMTTSService — Zero-cost server-side 24 kHz 16-bit mono PCM synthesizer.

Used automatically on Windows when cloud native-audio (Gemini Live / Google Cloud TTS)
credentials are not configured, so the frontend ALWAYS receives genuine streamed
24 kHz PCM chunks over WebSocket and plays them identically via Web Audio AudioBufferSourceNode.
"""

import logging
import os
import queue
import struct
import subprocess
import threading
from typing import Optional

logger = logging.getLogger("nyaya.voice.local_pcm_tts")

_PS_WORKER_SCRIPT = r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voices = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled })
$preferred = $voices | Where-Object { $_.VoiceInfo.Name -match 'Hazel|Zira|Heera|Neerja' } | Select-Object -First 1
if (-not $preferred) { $preferred = $voices | Select-Object -First 1 }
if ($preferred) { $synth.SelectVoice($preferred.VoiceInfo.Name) }
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(
    24000,
    [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
    [System.Speech.AudioFormat.AudioChannel]::Mono
)
$stdout = [Console]::OpenStandardOutput()
while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $text = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line))
    if ([string]::IsNullOrWhiteSpace($text)) {
        $stdout.Write([BitConverter]::GetBytes([int]0), 0, 4)
        $stdout.Flush()
        continue
    }
    $ms = New-Object System.IO.MemoryStream
    $synth.SetOutputToAudioStream($ms, $fmt)
    $synth.Speak($text)
    $bytes = $ms.ToArray()
    $ms.Dispose()
    $lenBytes = [BitConverter]::GetBytes([int]$bytes.Length)
    $stdout.Write($lenBytes, 0, 4)
    if ($bytes.Length -gt 0) {
        $stdout.Write($bytes, 0, $bytes.Length)
    }
    $stdout.Flush()
}
"""


class LocalPCMTTSService:
    """
    Persistent local Windows SpeechSynthesizer PCM worker outputting raw
    24,000 Hz signed 16-bit mono PCM bytes with zero external API fees.
    """

    def __init__(self, sample_rate: int = 24000):
        self.sample_rate = sample_rate
        self._proc: Optional[subprocess.Popen] = None
        self._lock = threading.Lock()
        self._available_checked = False
        self._available = False

    def _start_worker(self) -> bool:
        if os.name != "nt":
            return False
        if self._proc and self._proc.poll() is None:
            return True
        try:
            self._proc = subprocess.Popen(
                ["powershell", "-NoProfile", "-NonInteractive", "-Command", _PS_WORKER_SCRIPT],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                bufsize=0,
            )
            return True
        except Exception as exc:
            logger.warning("LocalPCMTTS worker failed to start: %s", exc)
            self._proc = None
            return False

    @property
    def is_available(self) -> bool:
        if os.name != "nt":
            return False
        if not self._available_checked:
            with self._lock:
                if not self._available_checked:
                    self._available = self._start_worker()
                    self._available_checked = True
        return self._available

    def synthesize_pcm24k(self, text: str) -> bytes:
        """Synthesize text into raw 24 kHz 16-bit mono PCM bytes."""
        clean = (text or "").strip()
        if not clean or os.name != "nt":
            return b""

        import base64

        with self._lock:
            if not self._start_worker() or not self._proc or not self._proc.stdin or not self._proc.stdout:
                raise RuntimeError("Local PCM TTS worker is unavailable.")
            try:
                encoded = base64.b64encode(clean.encode("utf-8")).decode("ascii") + "\n"
                self._proc.stdin.write(encoded.encode("ascii"))
                self._proc.stdin.flush()

                header = self._read_exact(self._proc.stdout, 4)
                if len(header) < 4:
                    raise RuntimeError("Local PCM TTS worker closed stdout unexpectedly.")
                length = struct.unpack("<i", header)[0]
                if length <= 0:
                    return b""
                pcm = self._read_exact(self._proc.stdout, length)
                return pcm
            except Exception:
                self.close()
                raise

    @staticmethod
    def _read_exact(stream, num_bytes: int) -> bytes:
        chunks = []
        remaining = num_bytes
        while remaining > 0:
            chunk = stream.read(remaining)
            if not chunk:
                break
            chunks.append(chunk)
            remaining -= len(chunk)
        return b"".join(chunks)

    def close(self):
        if self._proc:
            try:
                if self._proc.stdin:
                    self._proc.stdin.close()
            except Exception:
                pass
            try:
                self._proc.terminate()
            except Exception:
                pass
            self._proc = None


default_local_pcm_tts = LocalPCMTTSService(sample_rate=24000)
