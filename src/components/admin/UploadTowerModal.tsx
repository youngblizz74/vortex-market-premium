import React, { useState, useRef } from 'react';
import {
  ArrowLeft,
  UploadCloud,
  CheckCircle2,
  FileUp,
  Image as ImageIcon,
  Upload,
  Loader2,
  AlertTriangle,
  X,
} from 'lucide-react';
import { uploadApkFile, uploadImageAsset } from '../../lib/api';
import { INITIAL_CATEGORIES } from '../../data/seedCatalog';
import {
  CURRENCY_MAP,
  convertToUsd,
  type CurrencyCode,
} from '../../lib/platformSettings';
import { CustomSelect } from './CustomSelect';

interface UploadTowerModalProps {
  open: boolean;
  currencyCode?: CurrencyCode;
  onClose: () => void;
  onUploadApp: (data: {
    title: string;
    category: string;
    price: number;
    description: string;
    iconUrl?: string;
    bannerUrl?: string;
    featured?: boolean;
    apkStorageId?: string;
    fileSizeBytes?: number;
    fileSizeLabel?: string;
    sha256?: string;
  }) => Promise<void>;
}

export function UploadTowerModal({
  open,
  currencyCode = 'USD',
  onClose,
  onUploadApp,
}: UploadTowerModalProps) {
  const activeCurrency = CURRENCY_MAP[currencyCode] || CURRENCY_MAP.USD;
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Tools');
  const [price, setPrice] = useState('0');
  const [description, setDescription] = useState('');
  const [featured, setFeatured] = useState(true);

  // Icon state (Upload or URL link)
  const [iconUrl, setIconUrl] = useState('');
  const [iconMode, setIconMode] = useState<'upload' | 'link'>('upload');
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const iconInputRef = useRef<HTMLInputElement>(null);

  // Cover / Banner state (Upload or URL link)
  const [bannerUrl, setBannerUrl] = useState('');
  const [bannerMode, setBannerMode] = useState<'upload' | 'link'>('upload');
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  // APK upload state
  const [apkFileName, setApkFileName] = useState('');
  const [apkUploadPct, setApkUploadPct] = useState(0);
  const [uploadingApk, setUploadingApk] = useState(false);
  const [apkMeta, setApkMeta] = useState<{
    apkStorageId: string;
    fileSizeBytes: number;
    fileSizeLabel: string;
    sha256: string;
  } | null>(null);

  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  if (!open) return null;

  const resetForm = () => {
    setTitle('');
    setCategory('Tools');
    setPrice('0');
    setDescription('');
    setFeatured(true);
    setIconUrl('');
    setBannerUrl('');
    setApkFileName('');
    setApkUploadPct(0);
    setApkMeta(null);
    setFormError('');
  };

  const handleIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingIcon(true);
    setFormError('');
    try {
      const res = await uploadImageAsset(file);
      setIconUrl(res.url);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to upload app icon.');
    } finally {
      setUploadingIcon(false);
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    setFormError('');
    try {
      const res = await uploadImageAsset(file);
      setBannerUrl(res.url);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to upload cover/banner image.');
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleApkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingApk(true);
    setApkFileName(file.name);
    setApkUploadPct(5);
    setFormError('');
    try {
      const res = await uploadApkFile(file, (pct) => setApkUploadPct(pct));
      setApkMeta({
        apkStorageId: res.storageId,
        fileSizeBytes: res.fileSizeBytes,
        fileSizeLabel: res.fileSizeLabel,
        sha256: res.sha256,
      });
    } catch (err) {
      setApkFileName('');
      setApkMeta(null);
      setFormError(err instanceof Error ? err.message : 'Failed to upload APK file.');
    } finally {
      setUploadingApk(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || uploadingIcon || uploadingBanner || uploadingApk) return;
    setSubmitting(true);
    setFormError('');
    try {
      const numericLocal = Math.max(0, Number(price) || 0);
      const canonicalUsd = currencyCode === 'USD' ? numericLocal : convertToUsd(numericLocal, currencyCode);
      await onUploadApp({
        title: title.trim(),
        category,
        price: canonicalUsd,
        description: description.trim(),
        iconUrl: iconUrl.trim() || undefined,
        bannerUrl: bannerUrl.trim() || undefined,
        featured,
        ...(apkMeta || {}),
      });
      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        resetForm();
        onClose();
      }, 1200);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to publish product. Check fields and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0D0F13] overflow-y-auto flex flex-col text-[#F3F4F6]">
      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-[#0D0F13]/95 backdrop-blur-md border-b border-white/10">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 text-emerald-400" />
              <span>Back to Upload Center</span>
            </button>
            <div className="h-4 w-px bg-white/15 hidden sm:block" />
            <div className="flex items-center gap-2">
              <span className="font-bold text-white text-base">Upload Tower</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Full Page Canvas */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-6 py-8 space-y-6">
        <div className="p-6 sm:p-8 rounded-2xl bg-[#13161D] border border-white/10 space-y-6 shadow-2xl">
          <div className="flex items-center gap-4 border-b border-white/10 pb-5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
              <UploadCloud className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Administrative APK & Product Upload Tower</h1>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                Upload new application packages, configure visual branding, set pricing, and publish directly
              </p>
            </div>
          </div>

          {formError && (
            <div className="p-4 rounded-xl bg-red-500/15 border border-red-500/35 flex items-center gap-3 text-red-300 text-xs font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{formError}</span>
            </div>
          )}

          {success ? (
            <div className="p-8 text-center space-y-3 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl">
              <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
              <p className="text-lg font-bold text-white">Product Successfully Uploaded & Published to Marketplace!</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Left Column: Product Details & Media */}
                <div className="space-y-5">
                  <div>
                    <label className="block text-xs font-semibold text-white mb-1.5">App / Product Title</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Apex Optimizer Pro"
                      className="w-full px-4 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-emerald-500 outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-white mb-1.5">Category</label>
                      <CustomSelect
                        value={category}
                        onChange={setCategory}
                        options={INITIAL_CATEGORIES.map((c) => ({
                          value: c.name,
                          label: c.name,
                        }))}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-white mb-1.5">
                        Price ({activeCurrency.code} — {activeCurrency.symbol})
                      </label>
                      <input
                        type="number"
                        step={activeCurrency.decimals === 0 ? '1' : '0.01'}
                        min="0"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-emerald-500 outline-none font-mono"
                      />
                      {currencyCode !== 'USD' && Number(price) > 0 && (
                        <p className="text-[10px] text-emerald-400 mt-1 font-mono">
                          ≈ ${convertToUsd(Number(price) || 0, currencyCode).toFixed(2)} USD stored
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-white mb-1.5">Description & Features</label>
                    <textarea
                      rows={4}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Eleza sifa na faida za app hii kwa undani..."
                      className="w-full px-4 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-emerald-500 outline-none"
                    />
                  </div>

                  <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#1C2029] border border-white/10 cursor-pointer">
                    <div>
                      <span className="block text-xs font-semibold text-white">Show in Home Spotlight Carousel</span>
                      <span className="block text-[11px] text-[#9CA3AF]">
                        Feature this app prominently on the Market App home banner
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={featured}
                      onChange={(e) => setFeatured(e.target.checked)}
                      className="w-4 h-4 accent-emerald-500"
                    />
                  </label>
                </div>

                {/* Right Column: Visual Artwork & APK File */}
                <div className="space-y-5">
                  {/* App Icon Upload / URL */}
                  <div className="p-4 rounded-xl bg-[#1C2029] border border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <ImageIcon className="w-4 h-4 text-emerald-400" />
                        App Icon (Upload File / Image URL)
                      </label>
                      <div className="inline-flex p-0.5 bg-black/40 rounded-lg border border-white/10 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setIconMode('upload')}
                          className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                            iconMode === 'upload'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          Upload File
                        </button>
                        <button
                          type="button"
                          onClick={() => setIconMode('link')}
                          className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                            iconMode === 'link'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          Image Link
                        </button>
                      </div>
                    </div>

                    {iconMode === 'upload' ? (
                      <div className="flex items-center gap-3">
                        <input
                          ref={iconInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/*"
                          onChange={handleIconUpload}
                          className="hidden"
                          id="tower-icon-file-input"
                        />
                        <label
                          htmlFor="tower-icon-file-input"
                          className="flex-1 py-3 px-3 rounded-xl border border-dashed border-white/20 hover:border-emerald-400/50 cursor-pointer bg-white/[0.02] text-center text-xs text-[#9CA3AF] hover:text-white transition-colors flex items-center justify-center gap-2"
                        >
                          {uploadingIcon ? (
                            <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                          ) : (
                            <Upload className="w-4 h-4 text-emerald-400" />
                          )}
                          <span>{uploadingIcon ? 'Uploading icon...' : iconUrl ? 'Change Icon' : 'Click to Upload App Icon'}</span>
                        </label>
                        {iconUrl && (
                          <div className="relative shrink-0">
                            <img
                              src={iconUrl}
                              alt="Icon"
                              className="w-12 h-12 rounded-xl object-cover border border-emerald-500/40"
                            />
                            <button
                              type="button"
                              onClick={() => setIconUrl('')}
                              aria-label="Clear icon"
                              className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center border border-white/20"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={iconUrl}
                          onChange={(e) => setIconUrl(e.target.value)}
                          placeholder="https://.../icon.png or /api/assets/..."
                          className="flex-1 px-3 py-2.5 rounded-xl bg-black/40 border border-white/10 text-white text-xs outline-none"
                        />
                        {iconUrl && (
                          <img
                            src={iconUrl}
                            alt="Icon"
                            className="w-10 h-10 rounded-xl object-cover border border-emerald-500/40 shrink-0"
                          />
                        )}
                      </div>
                    )}
                  </div>

                  {/* Cover / Banner Upload / URL */}
                  <div className="p-4 rounded-xl bg-[#1C2029] border border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <ImageIcon className="w-4 h-4 text-blue-400" />
                        Cover / Banner Artwork (Upload File / Image URL)
                      </label>
                      <div className="inline-flex p-0.5 bg-black/40 rounded-lg border border-white/10 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setBannerMode('upload')}
                          className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                            bannerMode === 'upload'
                              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          Upload File
                        </button>
                        <button
                          type="button"
                          onClick={() => setBannerMode('link')}
                          className={`px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                            bannerMode === 'link'
                              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          Image Link
                        </button>
                      </div>
                    </div>

                    {bannerMode === 'upload' ? (
                      <div className="flex items-center gap-3">
                        <input
                          ref={bannerInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/*"
                          onChange={handleBannerUpload}
                          className="hidden"
                          id="tower-banner-file-input"
                        />
                        <label
                          htmlFor="tower-banner-file-input"
                          className="flex-1 py-3 px-3 rounded-xl border border-dashed border-white/20 hover:border-blue-400/50 cursor-pointer bg-white/[0.02] text-center text-xs text-[#9CA3AF] hover:text-white transition-colors flex items-center justify-center gap-2"
                        >
                          {uploadingBanner ? (
                            <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                          ) : (
                            <Upload className="w-4 h-4 text-blue-400" />
                          )}
                          <span>{uploadingBanner ? 'Uploading banner...' : bannerUrl ? 'Change Banner' : 'Click to Upload Cover Artwork'}</span>
                        </label>
                        {bannerUrl && (
                          <div className="relative shrink-0">
                            <img
                              src={bannerUrl}
                              alt="Banner"
                              className="w-16 h-12 rounded-lg object-cover border border-blue-500/40"
                            />
                            <button
                              type="button"
                              onClick={() => setBannerUrl('')}
                              aria-label="Clear banner"
                              className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center border border-white/20"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={bannerUrl}
                          onChange={(e) => setBannerUrl(e.target.value)}
                          placeholder="https://.../cover.jpg or /api/assets/..."
                          className="flex-1 px-3 py-2.5 rounded-xl bg-black/40 border border-white/10 text-white text-xs outline-none"
                        />
                        {bannerUrl && (
                          <img
                            src={bannerUrl}
                            alt="Banner"
                            className="w-16 h-10 rounded-lg object-cover border border-blue-500/40 shrink-0"
                          />
                        )}
                      </div>
                    )}
                  </div>

                  {/* APK Package Drop Zone */}
                  <div className="p-5 rounded-xl border-2 border-dashed border-white/20 hover:border-emerald-400/50 text-center space-y-2 bg-white/[0.02] transition-colors">
                    <FileUp className="w-8 h-8 text-emerald-400 mx-auto" />
                    <p className="text-xs font-semibold text-white">APK & Universal Package File</p>
                    <p className="text-[11px] text-[#9CA3AF]">
                      {uploadingApk
                        ? `Uploading ${apkFileName} (${apkUploadPct}%)...`
                        : apkMeta
                          ? `Verified: ${apkFileName} (${apkMeta.fileSizeLabel})`
                          : 'Inasaidia faili zote za APK, ZIP, PDF hadi MB 500 kupitia chunked pipeline'}
                    </p>
                    <input
                      type="file"
                      onChange={handleApkUpload}
                      disabled={uploadingApk}
                      className="text-xs text-[#9CA3AF] file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-500/15 file:text-emerald-400 hover:file:bg-emerald-500/25"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-white/10">
                <button
                  type="submit"
                  disabled={submitting || uploadingIcon || uploadingBanner || uploadingApk}
                  className="w-full py-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#0D0F13] text-sm font-bold transition-all shadow-xl active:scale-[0.99] flex items-center justify-center gap-2"
                >
                  {submitting || uploadingIcon || uploadingBanner || uploadingApk ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UploadCloud className="w-4 h-4" />
                  )}
                  <span>
                    {uploadingIcon || uploadingBanner || uploadingApk
                      ? 'Waiting for file upload...'
                      : 'Publish Product Directly'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}

