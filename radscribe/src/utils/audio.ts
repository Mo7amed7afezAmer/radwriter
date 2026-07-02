// ============================================================
// utils/audio.ts (§12). startRecording() records with MediaRecorder
// and, on stop, decodes + re-encodes to mono 16-bit PCM WAV (base64)
// — every ASR backend accepts WAV (browsers natively record webm/opus
// which some providers reject).
// ============================================================

export interface Recording {
  stop: () => Promise<{ base64: string; mimeType: string } | null>;
  cancel: () => void;
}

export async function startRecording(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mr = new MediaRecorder(stream);
  const chunks: BlobPart[] = [];
  mr.ondataavailable = (e) => {
    if (e.data && e.data.size) chunks.push(e.data);
  };
  mr.start();
  let cancelled = false;
  const cleanup = () => stream.getTracks().forEach((t) => t.stop());

  return {
    stop: () =>
      new Promise((resolve, reject) => {
        mr.onstop = async () => {
          cleanup();
          if (cancelled) return resolve(null);
          try {
            const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
            if (blob.size < 1024) return resolve(null); // too short → no speech
            const base64 = await blobToWavBase64(blob);
            if (!base64) return resolve(null);
            resolve({ base64, mimeType: "audio/wav" });
          } catch (e) {
            // an undecodable/empty take is "no speech", not a hard failure
            console.warn("[audio] could not encode recording:", e);
            resolve(null);
          }
        };
        if (mr.state !== "inactive") mr.stop();
        else resolve(null);
      }),
    cancel: () => {
      cancelled = true;
      cleanup();
      if (mr.state !== "inactive") mr.stop();
    },
  };
}

export async function blobToWavBase64(blob: Blob): Promise<string> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const ctx = new AudioCtx();
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
  ctx.close();
  // Downsample to 16 kHz mono — standard for speech ASR and ~3x smaller than the
  // browser's native 44.1/48 kHz, so even long dictations stay well under the
  // request size limit (the old encoder kept 48 kHz and could 413 on long takes).
  const wav = encodeWavMono16(audioBuffer, 16000);
  return arrayBufferToBase64(wav);
}

// Encode an AudioBuffer to a mono 16-bit PCM WAV, resampled to targetRate.
export function encodeWavMono16(audioBuffer: AudioBuffer, targetRate = 16000): ArrayBuffer {
  const numCh = audioBuffer.numberOfChannels;
  const srcLen = audioBuffer.length;
  const srcRate = audioBuffer.sampleRate;

  // Downmix to mono
  const mono = new Float32Array(srcLen);
  for (let c = 0; c < numCh; c++) {
    const data = audioBuffer.getChannelData(c);
    for (let i = 0; i < srcLen; i++) mono[i] += data[i] / numCh;
  }

  // Linear-interpolation resample to targetRate
  const rate = targetRate && targetRate < srcRate ? targetRate : srcRate;
  let samples = mono;
  if (rate !== srcRate) {
    const ratio = rate / srcRate;
    const outLen = Math.max(1, Math.round(srcLen * ratio));
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const pos = i / ratio;
      const i0 = Math.floor(pos);
      const i1 = Math.min(i0 + 1, srcLen - 1);
      out[i] = mono[i0] + (mono[i1] - mono[i0]) * (pos - i0);
    }
    samples = out;
  }

  const len = samples.length;
  const buffer = new ArrayBuffer(44 + len * 2);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + len * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, "data");
  view.setUint32(40, len * 2, true);

  let off = 44;
  for (let i = 0; i < len; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    off += 2;
  }
  return buffer;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}
