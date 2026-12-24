export type UploadImageKind = 'icon' | 'banner' | 'screenshot' | 'avatar' | 'evidence';

const MAX_DIMENSION_BY_KIND: Record<UploadImageKind, number> = {
  icon: 512,
  avatar: 512,
  banner: 1280,
  screenshot: 1280,
  evidence: 1600,
};

const TARGET_MIME_BY_KIND: Record<UploadImageKind, 'image/png' | 'image/webp' | 'image/jpeg'> = {
  icon: 'image/png',
  avatar: 'image/webp',
  banner: 'image/webp',
  screenshot: 'image/webp',
  evidence: 'image/jpeg',
};

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode image in browser'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Normalizes any browser-decodable image (including phone HEIC/BMP/AVIF/oversized PNG/JPG)
 * into a clean, sized PNG/WebP/JPEG File so server magic-byte checks pass reliably and previews load fast.
 * Animated GIFs and undecodable files fall back to the original File.
 */
export async function normalizeImageForUpload(
  file: File,
  kind: UploadImageKind = 'screenshot'
): Promise<File> {
  if (typeof document === 'undefined' || !file.type.startsWith('image/')) {
    return file;
  }

  // Preserve animated GIFs as-is (server supports GIF magic bytes).
  if (file.type === 'image/gif') {
    return file;
  }

  try {
    const img = await loadImageElement(file);
    const maxDim = MAX_DIMENSION_BY_KIND[kind] || 1280;
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;

    if (!srcW || !srcH) {
      return file;
    }

    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return file;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const preferredMime = TARGET_MIME_BY_KIND[kind] || 'image/webp';
    if (preferredMime === 'image/jpeg') {
      ctx.fillStyle = '#0D0F13';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let blob = await canvasToBlob(canvas, preferredMime, preferredMime === 'image/png' ? 1 : 0.88);
    let actualMime = preferredMime;

    // Older Safari/WebView may not support image/webp encoding and returns image/png.
    if (!blob || (preferredMime === 'image/webp' && blob.type !== 'image/webp')) {
      actualMime = kind === 'icon' ? 'image/png' : 'image/jpeg';
      if (actualMime === 'image/jpeg') {
        ctx.fillStyle = '#0D0F13';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
      }
      blob = await canvasToBlob(canvas, actualMime, actualMime === 'image/png' ? 1 : 0.88);
    }

    if (!blob) {
      return file;
    }

    const ext =
      actualMime === 'image/png'
        ? '.png'
        : actualMime === 'image/webp'
        ? '.webp'
        : '.jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || kind;
    return new File([blob], `${baseName}${ext}`, {
      type: actualMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}
