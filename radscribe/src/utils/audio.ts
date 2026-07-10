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
  // Decode inside a 16 kHz OfflineAudioContext: the browser resamples natively
  // during decode, so samples arrive already at ASR rate — ~3x less memory than
  // decoding at the mic's 44.1/48 kHz and no per-sample JS resample loop. Unlike
  // a real AudioContext, an offline one takes no audio-device handle (browsers
  // cap concurrent hardware contexts) and needs no close().
  const OfflineCtx =
    window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
  const ctx = new OfflineCtx(1, 1, 16000);
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
  const wav = encodeWavMono16(audioBuffer, 16000);
  return blobToBase64(new Blob([wav]));
}

// Encode an AudioBuffer to a mono 16-bit PCM WAV, resampled to targetRate.
export function encodeWavMono16(audioBuffer: AudioBuffer, targetRate = 16000): ArrayBuffer {
  const numCh = audioBuffer.numberOfChannels;
  const srcLen = audioBuffer.length;
  const srcRate = audioBuffer.sampleRate;

  // Downmix to mono — mono input is used as-is (no copy); multi-channel hoists
  // the 1/numCh out of the inner loop (multiply beats divide per sample)
  let mono: Float32Array;
  if (numCh === 1) {
    mono = audioBuffer.getChannelData(0);
  } else {
    mono = new Float32Array(srcLen);
    const inv = 1 / numCh;
    for (let c = 0; c < numCh; c++) {
      const data = audioBuffer.getChannelData(c);
      for (let i = 0; i < srcLen; i++) mono[i] += data[i] * inv;
    }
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

// Blob → base64 with the browser's native encoder (FileReader data URL).
// The old path built the string in JS — a 32k-element array + fromCharCode per
// chunk, concatenated across tens of MB for a long take — churning memory and
// blocking the main thread for seconds.
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = reader.result as string;
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error("base64 encode failed"));
    reader.readAsDataURL(blob);
  });
}
