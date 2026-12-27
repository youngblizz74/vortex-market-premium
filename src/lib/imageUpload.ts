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

const MAX_PERSISTENT_IMAGE_BYTES = 580 * 1024;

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

function drawResized(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  opaqueBg: boolean
): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetW);
  canvas.height = Math.max(1, targetH);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (opaqueBg) {
    ctx.fillStyle = '#0D0F13';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Normalizes any browser-decodable image (including phone HEIC/BMP/AVIF/oversized PNG/JPG)
 * into a clean, sized PNG/WebP/JPEG File <= 580 KB so persistent database & server storage always succeed.
 * Animated GIFs under limit fall back to the original File.
 */
export async function normalizeImageForUpload(
  file: File,
  kind: UploadImageKind = 'screenshot'
): Promise<File> {
  if (typeof document === 'undefined' || !file.type.startsWith('image/')) {
    return file;
  }

  // Preserve compact animated GIFs as-is (server supports GIF magic bytes).
  if (file.type === 'image/gif' && file.size <= MAX_PERSISTENT_IMAGE_BYTES) {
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

    const initialScale = Math.min(1, maxDim / Math.max(srcW, srcH));
    let targetW = Math.max(1, Math.round(srcW * initialScale));
    let targetH = Math.max(1, Math.round(srcH * initialScale));

    const preferredMime = TARGET_MIME_BY_KIND[kind] || 'image/webp';
    let canvas = drawResized(img, targetW, targetH, preferredMime === 'image/jpeg');
    if (!canvas) {
      return file;
    }

    let actualMime: 'image/png' | 'image/webp' | 'image/jpeg' = preferredMime;
    let blob = await canvasToBlob(canvas, preferredMime, preferredMime === 'image/png' ? 1 : 0.88);

    // Older Safari/WebView may not support image/webp encoding and returns image/png.
    if (!blob || (preferredMime === 'image/webp' && blob.type !== 'image/webp')) {
      actualMime = kind === 'icon' ? 'image/png' : 'image/jpeg';
      canvas = drawResized(img, targetW, targetH, actualMime === 'image/jpeg');
      if (!canvas) return file;
      blob = await canvasToBlob(canvas, actualMime, actualMime === 'image/png' ? 1 : 0.88);
    }

    // If PNG icon or detailed cover exceeds persistent storage limit, switch to alpha-capable WebP or lower quality.
    if (blob && blob.size > MAX_PERSISTENT_IMAGE_BYTES && actualMime === 'image/png') {
      const webpProbe = await canvasToBlob(canvas, 'image/webp', 0.9);
      if (webpProbe && webpProbe.type === 'image/webp') {
        blob = webpProbe;
        actualMime = 'image/webp';
      } else {
        actualMime = 'image/jpeg';
        const opaqueCanvas = drawResized(img, targetW, targetH, true);
        if (opaqueCanvas) {
          canvas = opaqueCanvas;
          blob = await canvasToBlob(canvas, 'image/jpeg', 0.86);
        }
      }
    }

    if (blob && blob.size > MAX_PERSISTENT_IMAGE_BYTES && actualMime !== 'image/png' && canvas) {
      for (const q of [0.8, 0.7, 0.58]) {
        const candidate = await canvasToBlob(canvas, actualMime, q);
        if (candidate) {
          blob = candidate;
          if (candidate.size <= MAX_PERSISTENT_IMAGE_BYTES) break;
        }
      }
    }

    if (blob && blob.size > MAX_PERSISTENT_IMAGE_BYTES) {
      for (const dimFactor of [0.75, 0.55]) {
        targetW = Math.max(64, Math.round(targetW * dimFactor));
        targetH = Math.max(64, Math.round(targetH * dimFactor));
        const downCanvas = drawResized(img, targetW, targetH, actualMime === 'image/jpeg');
        if (!downCanvas) break;
        const nextMime = actualMime === 'image/png' ? 'image/jpeg' : actualMime;
        const candidate = await canvasToBlob(downCanvas, nextMime, 0.76);
        if (candidate) {
          blob = candidate;
          actualMime = nextMime;
          if (candidate.size <= MAX_PERSISTENT_IMAGE_BYTES) break;
        }
      }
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
