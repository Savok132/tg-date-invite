/**
 * Стискає завантажене фото на клієнті (до 900px, WebP/JPEG),
 * щоб воно миттєво відкривалося в Telegram Web і легко лягало у Cloudflare KV.
 */
export async function compressImageFile(file: File, maxSize = 900, quality = 0.82): Promise<Blob> {
  const dataUrl = await readAsDataUrl(file);
  const img = await loadImage(dataUrl);
  const ratio = Math.min(1, maxSize / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * ratio));
  const height = Math.max(1, Math.round(img.height * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(img, 0, 0, width, height);
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        resolve(blob || file);
      },
      'image/jpeg',
      quality,
    );
  });
}

export function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export function pickSupportedMimeType(candidates: string[]): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

/**
 * Програє ніжну вбудовану мелодію-шкатулку через Web Audio API,
 * якщо користувач обрав вініл/CD/касету, але ще не записав своє голосове.
 */
export function playGentlePreviewMelody(): () => void {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => {};

  const ctx = new AudioCtx();
  const master = ctx.createGain();
  master.gain.value = 0.08;
  master.connect(ctx.destination);

  const notes = [523.25, 659.25, 783.99, 659.25, 698.46, 587.33, 523.25, 392.0];
  let step = 0;
  let stopped = false;

  const scheduleNote = () => {
    if (stopped) return;
    const freq = notes[step % notes.length];
    step += 1;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.9, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.78);
  };

  scheduleNote();
  const timer = window.setInterval(scheduleNote, 620);

  return () => {
    stopped = true;
    window.clearInterval(timer);
    ctx.close().catch(() => {});
  };
}
