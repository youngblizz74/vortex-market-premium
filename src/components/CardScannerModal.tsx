import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, ScanLine, Upload, X } from 'lucide-react';
import { formatCardNumber, stripCardDigits } from '../lib/cardBrand';

interface CardScannerModalProps {
  onDetected: (digits: string) => void;
  onClose: () => void;
}

interface TextDetectorResult {
  rawValue?: string;
}

interface TextDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<TextDetectorResult[]>;
}

declare global {
  interface Window {
    TextDetector?: new () => TextDetectorLike;
  }
}

function extractCardDigitsFromText(rawText: string): string | null {
  const candidates = rawText.match(/(?:\d[\s-]?){13,19}/g);
  if (!candidates) return null;
  for (const c of candidates) {
    const clean = stripCardDigits(c);
    if (clean.length >= 13 && clean.length <= 19) {
      return clean;
    }
  }
  return null;
}

/**
 * In-app dark OLED card scanner modal using live rear camera preview.
 * Uses native browser TextDetector when supported; never fabricates card digits.
 */
export function CardScannerModal({ onDetected, onClose }: CardScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'unavailable'>('starting');
  const [statusMessage, setStatusMessage] = useState('Align your card inside the frame.');
  const [scanning, setScanning] = useState(false);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (active) {
          setCameraState('unavailable');
          setStatusMessage('Camera preview is unavailable here. Upload a card photo or enter digits manually.');
        }
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraState('active');
      } catch {
        if (active) {
          setCameraState('unavailable');
          setStatusMessage('Camera access denied or blocked. Upload a card photo or type your card number.');
        }
      }
    };
    void startCamera();
    return () => {
      active = false;
      stopCamera();
    };
  }, []);

  const runDetectionOnSource = async (source: ImageBitmapSource) => {
    if (!window.TextDetector) {
      setStatusMessage(
        'Card frame captured. Auto-OCR is not supported by this browser — please type the card digits to identify your card type.'
      );
      return;
    }
    try {
      const detector = new window.TextDetector();
      const blocks = await detector.detect(source);
      const joined = blocks.map((b) => b.rawValue || '').join(' ');
      const found = extractCardDigitsFromText(joined);
      if (found) {
        stopCamera();
        onDetected(formatCardNumber(found));
        return;
      }
      setStatusMessage('No readable card number found. Adjust lighting and hold steady.');
    } catch {
      setStatusMessage('Could not read card text. Try brighter lighting or type the digits.');
    }
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0) return;
    setScanning(true);
    try {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        await runDetectionOnSource(canvas);
      }
    } finally {
      setScanning(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanning(true);
    setStatusMessage('Scanning card photo…');
    try {
      const bitmap = await createImageBitmap(file);
      await runDetectionOnSource(bitmap);
      bitmap.close();
    } catch {
      setStatusMessage('Could not process that image. Please try another photo or enter digits manually.');
    } finally {
      setScanning(false);
    }
  };

  return (
    <div
      className="backdrop-enter absolute inset-0 z-50 bg-black/95 backdrop-blur-md rounded-[24px] p-4 flex flex-col justify-between gap-3 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Scan payment card"
    >
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ScanLine className="w-4 h-4 text-[#4ADE80] shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white truncate">Scan Card</h3>
            <p className="text-[10px] text-[#8E8E93] truncate">Images stay strictly on your device</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          aria-label="Close card scanner"
          className="w-8 h-8 rounded-full bg-[#1C1C1F] text-white hover:bg-[#2A2A2F] flex items-center justify-center shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Viewfinder Frame */}
      <div className="flex-1 min-h-0 rounded-[20px] bg-[#0B0B0D] border border-white/[0.09] relative overflow-hidden flex items-center justify-center">
        {cameraState !== 'unavailable' ? (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover opacity-90"
            />
            {cameraState === 'starting' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/75 text-white">
                <Loader2 className="w-6 h-6 animate-spin" />
                <span className="text-xs text-[#A3A3A3]">Opening camera…</span>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 p-6 text-center text-[#9CA3AF]">
            <Camera className="w-8 h-8 text-white/40" />
            <p className="text-xs max-w-[240px] leading-relaxed">{statusMessage}</p>
          </div>
        )}

        {/* Crisp Card Reticle Guide */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-5 sm:inset-x-10 aspect-[1.586/1] max-h-[78%] mx-auto rounded-2xl border-2 border-white/70 shadow-[0_0_0_999px_rgba(0,0,0,0.48)]"
        >
          <span className="absolute -top-0.5 -left-0.5 w-5 h-5 border-t-[3px] border-l-[3px] border-[#4ADE80] rounded-tl-xl" />
          <span className="absolute -top-0.5 -right-0.5 w-5 h-5 border-t-[3px] border-r-[3px] border-[#4ADE80] rounded-tr-xl" />
          <span className="absolute -bottom-0.5 -left-0.5 w-5 h-5 border-b-[3px] border-l-[3px] border-[#4ADE80] rounded-bl-xl" />
          <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 border-b-[3px] border-r-[3px] border-[#4ADE80] rounded-br-xl" />
          <span className="absolute inset-x-3 top-1/2 h-px bg-[#4ADE80]/80 shadow-[0_0_8px_#4ADE80]" />
        </div>
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {/* Footer Status + Controls */}
      <div className="shrink-0 space-y-2.5">
        <p className="text-[11px] text-[#A3A3A3] text-center leading-snug">{statusMessage}</p>
        <div className="flex items-center gap-2">
          {cameraState === 'active' && (
            <button
              type="button"
              disabled={scanning}
              onClick={handleCaptureFrame}
              className="flex-1 h-10 rounded-full bg-white text-black hover:bg-neutral-200 disabled:opacity-50 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {scanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanLine className="w-3.5 h-3.5" />}
              Scan Frame
            </button>
          )}
          <label className="flex-1 h-10 rounded-full bg-[#222226] hover:bg-[#2E2E33] text-white text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors">
            <Upload className="w-3.5 h-3.5" />
            Photo / File
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={handlePhotoUpload}
            />
          </label>
        </div>
      </div>
    </div>
  );
}
