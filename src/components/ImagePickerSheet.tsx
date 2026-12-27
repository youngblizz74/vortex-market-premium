import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Images,
  Link as LinkIcon,
  Loader2,
  RefreshCw,
  Upload,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  importImageFromUrl,
  listUploadedAssets,
  uploadImageAsset,
  type UploadedAssetItem,
} from '../lib/api';
import type { UploadImageKind } from '../lib/imageUpload';

export interface ImagePickerSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  kind?: UploadImageKind;
  multiple?: boolean;
  maxSelect?: number;
  currentCount?: number;
  onSelect: (urls: string[]) => void;
  onFileSelected?: (file: File) => void;
}

export function ImagePickerSheet({
  open,
  onClose,
  title = 'Chagua Picha (Gallery)',
  subtitle = 'Upload kutoka kwenye kifaa, chagua kutoka Gallery iliyohifadhiwa, au vuta kupitia link.',
  kind = 'screenshot',
  multiple = false,
  maxSelect = 8,
  currentCount = 0,
  onSelect,
  onFileSelected,
}: ImagePickerSheetProps) {
  const [activeTab, setActiveTab] = useState<'device' | 'gallery' | 'url'>('device');
  const [uploading, setUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const [error, setError] = useState('');

  // Saved server gallery
  const [galleryItems, setGalleryItems] = useState<UploadedAssetItem[]>([]);
  const [loadingGallery, setLoadingGallery] = useState(false);
  const [selectedUrls, setSelectedUrls] = useState<string[]>([]);

  // URL importer state
  const [urlInput, setUrlInput] = useState('');
  const [importingUrl, setImportingUrl] = useState(false);
  const [importedPreviewUrl, setImportedPreviewUrl] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const remainingSlots = multiple ? Math.max(0, maxSelect - currentCount) : 1;

  const loadGallery = useCallback(async () => {
    setLoadingGallery(true);
    setError('');
    try {
      const items = await listUploadedAssets();
      setGalleryItems(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindwa kufungua media gallery.');
    } finally {
      setLoadingGallery(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSelectedUrls([]);
    setImportedPreviewUrl('');
    setPreviewFailed(false);
    setUploadProgressText('');
    if (activeTab === 'gallery') {
      loadGallery();
    }
  }, [open, activeTab, loadGallery]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const handleFilesPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const fileList = Array.from(input.files || []);
    if (!fileList.length) {
      input.value = '';
      return;
    }

    const filesToUpload = multiple
      ? fileList.slice(0, Math.max(1, remainingSlots))
      : [fileList[0]];

    setUploading(true);
    setError('');
    const uploaded: string[] = [];

    try {
      for (let i = 0; i < filesToUpload.length; i++) {
        const f = filesToUpload[i];
        setUploadProgressText(
          filesToUpload.length > 1
            ? `Inapakia picha ${i + 1} kati ya ${filesToUpload.length}…`
            : `Inapakia "${f.name}"…`
        );
        const res = await uploadImageAsset(f, kind);
        uploaded.push(res.url);
        if (onFileSelected && i === 0) onFileSelected(f);
      }
      if (uploaded.length > 0) {
        onSelect(uploaded);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindwa kupakia picha. Jaribu tena.');
    } finally {
      setUploading(false);
      setUploadProgressText('');
      input.value = '';
    }
  };

  const toggleGallerySelect = (url: string) => {
    if (!multiple) {
      onSelect([url]);
      onClose();
      return;
    }
    setSelectedUrls((prev) => {
      if (prev.includes(url)) return prev.filter((u) => u !== url);
      if (prev.length >= Math.max(1, remainingSlots)) return prev;
      return [...prev, url];
    });
  };

  const handleConfirmGallerySelection = () => {
    if (selectedUrls.length === 0) return;
    onSelect(selectedUrls);
    onClose();
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = urlInput.trim();
    if (!cleaned) return;
    setImportingUrl(true);
    setError('');
    setImportedPreviewUrl('');
    setPreviewFailed(false);
    try {
      const res = await importImageFromUrl(cleaned, kind);
      setImportedPreviewUrl(res.url);
      setGalleryItems((prev) => [
        { url: res.url, fileName: res.fileName, mime: res.mime, sizeBytes: 0, createdAtMs: Date.now() },
        ...prev.filter((item) => item.url !== res.url),
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kuvuta picha kutoka kwenye link hiyo. Hakikisha link iko wazi (public).'
      );
    } finally {
      setImportingUrl(false);
    }
  };

  const handleUseImportedUrl = () => {
    if (!importedPreviewUrl) return;
    onSelect([importedPreviewUrl]);
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Dimmed Backdrop */}
      <div
        className="backdrop-fade-in fixed inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Bottom Sheet Panel */}
      <div className="sheet-slide-up relative z-10 w-full max-w-2xl mx-auto bg-[#13161D] border-t border-x border-white/15 rounded-t-3xl shadow-2xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Grab Handle */}
        <div className="pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-11 h-1.5 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="px-5 pt-2 pb-3 flex items-start justify-between gap-3 border-b border-white/10 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white truncate">{title}</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Funga gallery"
            className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 text-[#9CA3AF] hover:text-white flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 shrink-0">
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#0D0F13] border border-white/10 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('device')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl font-semibold transition-colors ${
                activeTab === 'device'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                  : 'text-[#9CA3AF] hover:text-white border border-transparent'
              }`}
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Kifaa</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('gallery')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl font-semibold transition-colors ${
                activeTab === 'gallery'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                  : 'text-[#9CA3AF] hover:text-white border border-transparent'
              }`}
            >
              <Images className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Gallery</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('url')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl font-semibold transition-colors ${
                activeTab === 'url'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                  : 'text-[#9CA3AF] hover:text-white border border-transparent'
              }`}
            >
              <LinkIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Link / URL</span>
            </button>
          </div>
        </div>

        {/* Hidden Inputs */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple={multiple}
          onChange={handleFilesPicked}
          className="hidden"
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFilesPicked}
          className="hidden"
        />

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/35 text-xs text-red-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* TAB 1: DEVICE GALLERY / CAMERA */}
          {activeTab === 'device' && (
            <div className="space-y-3">
              {uploading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-3 bg-[#0D0F13] border border-emerald-500/30 rounded-2xl">
                  <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
                  <p className="text-sm font-semibold text-white">{uploadProgressText || 'Inapakia picha…'}</p>
                  <p className="text-[11px] text-[#9CA3AF]">Picha inarekebishwa kiotomatiki ili ionekane vizuri kila mahali.</p>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={multiple && remainingSlots <= 0}
                    className="w-full p-5 rounded-2xl bg-[#0D0F13] hover:bg-emerald-500/10 border-2 border-dashed border-white/20 hover:border-emerald-400/60 transition-all flex items-center gap-4 text-left disabled:opacity-50"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
                      <ImageIcon className="w-6 h-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-white">
                        {multiple ? 'Fungua Gallery ya Simu (Picha Nyingi)' : 'Fungua Gallery ya Simu / Kompyuta'}
                      </p>
                      <p className="text-xs text-[#9CA3AF] mt-0.5">
                        {multiple
                          ? `Inaunga mkono PNG, JPG, WebP, GIF · Nafasi zilizobaki: ${remainingSlots}`
                          : 'PNG, JPG, WebP, GIF · Upeo MB 12'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    disabled={multiple && remainingSlots <= 0}
                    className="w-full p-4 rounded-2xl bg-[#1C2029] hover:bg-white/10 border border-white/10 transition-all flex items-center gap-4 text-left disabled:opacity-50"
                  >
                    <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center text-sky-400 shrink-0">
                      <Camera className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white">Piga Picha kwa Kamera</p>
                      <p className="text-xs text-[#9CA3AF] mt-0.5">Fungua kamera moja kwa moja kutoka kwenye kifaa chako.</p>
                    </div>
                  </button>
                </>
              )}
            </div>
          )}

          {/* TAB 2: SAVED MEDIA GALLERY */}
          {activeTab === 'gallery' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#9CA3AF]">
                  Picha zilizowahi kupakiwa ({galleryItems.length})
                </p>
                <button
                  type="button"
                  onClick={loadGallery}
                  disabled={loadingGallery}
                  className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 font-medium"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingGallery ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {loadingGallery ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#9CA3AF]">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
                  <span>Inapakia Gallery…</span>
                </div>
              ) : galleryItems.length === 0 ? (
                <div className="py-10 px-4 text-center rounded-2xl bg-[#0D0F13] border border-white/10 space-y-2">
                  <Images className="w-8 h-8 text-[#6B7280] mx-auto" />
                  <p className="text-sm font-semibold text-white">Gallery haina picha bado</p>
                  <p className="text-xs text-[#9CA3AF]">
                    Upload picha kutoka tab ya <strong>Kifaa</strong> au vuta kupitia <strong>Link / URL</strong>.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {galleryItems.map((item) => {
                    const isPicked = selectedUrls.includes(item.url);
                    return (
                      <button
                        key={item.url}
                        type="button"
                        onClick={() => toggleGallerySelect(item.url)}
                        className={`relative aspect-square rounded-xl overflow-hidden bg-[#0D0F13] border-2 transition-all active:scale-95 ${
                          isPicked
                            ? 'border-emerald-400 ring-2 ring-emerald-400/35'
                            : 'border-white/10 hover:border-white/30'
                        }`}
                      >
                        <img
                          src={item.url}
                          alt={item.fileName}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                        {isPicked && (
                          <div className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-emerald-500 text-[#0D0F13] flex items-center justify-center shadow-lg">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {multiple && selectedUrls.length > 0 && (
                <div className="pt-2 sticky bottom-0 bg-[#13161D]">
                  <button
                    type="button"
                    onClick={handleConfirmGallerySelection}
                    className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-sm font-bold transition-colors"
                  >
                    Tumia Picha Zilizochaguliwa ({selectedUrls.length})
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: IMPORT FROM ANY MEDIA URL */}
          {activeTab === 'url' && (
            <form onSubmit={handleImportUrl} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-white">
                  Bandika Link ya Picha au Post ya Media (https://…)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    required
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://images.unsplash.com/... au link ya picha yoyote"
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/15 focus:border-emerald-400 text-sm text-white outline-none"
                  />
                  <button
                    type="submit"
                    disabled={importingUrl || !urlInput.trim()}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#0D0F13] text-xs font-bold shrink-0 transition-colors"
                  >
                    {importingUrl ? <Loader2 className="w-4 h-4 animate-spin" /> : <LinkIcon className="w-4 h-4" />}
                    <span>{importingUrl ? 'Inavuta…' : 'Vuta Picha'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#9CA3AF]">
                  Server itavuta picha kutoka website yoyote (inavuka hotlink/CORS blocks) na kuihifadhi kwenye gallery yako ili isipoteze mwonekano.
                </p>
              </div>

              {importedPreviewUrl && (
                <div className="rounded-2xl overflow-hidden bg-[#0D0F13] border border-emerald-500/40 space-y-3 p-3">
                  <div className="aspect-[16/9] w-full rounded-xl overflow-hidden bg-black/50 flex items-center justify-center">
                    {previewFailed ? (
                      <p className="text-xs text-amber-300">Picha imehifadhiwa lakini preview haikupakia.</p>
                    ) : (
                      <img
                        src={importedPreviewUrl}
                        alt="Imported preview"
                        onError={() => setPreviewFailed(true)}
                        className="w-full h-full object-contain"
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-emerald-400 font-semibold truncate">
                      Imefanikiwa kuvutwa &amp; kuhifadhiwa ✓
                    </span>
                    <button
                      type="button"
                      onClick={handleUseImportedUrl}
                      className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold shrink-0"
                    >
                      Tumia Picha Hii
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
