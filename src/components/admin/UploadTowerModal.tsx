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
import { ImagePickerSheet } from '../ImagePickerSheet';

interface UploadTowerModalProps {
  open: boolean;
  currencyCode?: CurrencyCode;
  onClose: () => void;
  onUploadApp: (data: {
    title: string;
    category: string;
    price: number;
    localPrice?: number;
    localCurrency?: string;
    description: string;
    iconUrl?: string;
    bannerUrl?: string;
    screenshots?: string[];
    featured?: boolean;
    versionName?: string;
    versionCode?: number;
    minAndroid?: string;
    apkStorageId?: string;
    fileSizeBytes?: number;
    fileSizeLabel?: string;
    sha256?: string;
  }) => Promise<void>;
}

function formatUploadError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: unknown;
        operationType?: unknown;
        path?: unknown;
      };
      const baseMsg = typeof parsed.error === 'string' && parsed.error.trim() ? parsed.error.trim() : fallback;
      const op = typeof parsed.operationType === 'string' ? parsed.operationType : '';
      const targetPath = typeof parsed.path === 'string' ? parsed.path : '';
      const detail = [op, targetPath].filter(Boolean).join(' · ');
      return detail ? `${baseMsg} (${detail})` : baseMsg;
    } catch {
      return trimmed;
    }
  }
  return trimmed;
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
  const [versionName, setVersionName] = useState('1.0.0');
  const [versionCode, setVersionCode] = useState(1);
  const [minAndroid, setMinAndroid] = useState('8.0+');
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
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const [pickerTarget, setPickerTarget] = useState<'icon' | 'banner' | 'screenshots' | null>(null);
  const [failedShots, setFailedShots] = useState<Record<string, boolean>>({});
  const [iconBroken, setIconBroken] = useState(false);
  const [bannerBroken, setBannerBroken] = useState(false);

  React.useEffect(() => {
    setIconBroken(false);
  }, [iconUrl]);

  React.useEffect(() => {
    setBannerBroken(false);
  }, [bannerUrl]);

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
    setVersionName('1.0.0');
    setVersionCode(1);
    setMinAndroid('8.0+');
    setDescription('');
    setFeatured(true);
    setIconUrl('');
    setBannerUrl('');
    setScreenshots([]);
    setFailedShots({});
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
      const res = await uploadImageAsset(file, 'icon');
      setIconBroken(false);
      setIconUrl(res.url);
    } catch (err) {
      setFormError(formatUploadError(err, 'Failed to upload app icon.'));
    } finally {
      setUploadingIcon(false);
      e.target.value = '';
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    setFormError('');
    try {
      const res = await uploadImageAsset(file, 'banner');
      setBannerBroken(false);
      setBannerUrl(res.url);
    } catch (err) {
      setFormError(formatUploadError(err, 'Failed to upload cover/banner image.'));
    } finally {
      setUploadingBanner(false);
      e.target.value = '';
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
      const extracted = res.scanReport?.apkMetadata;
      if (extracted?.versionName) setVersionName(extracted.versionName);
      if (typeof extracted?.versionCode === 'number' && extracted.versionCode > 0) {
        setVersionCode(extracted.versionCode);
      }
      if (extracted?.minAndroid) setMinAndroid(extracted.minAndroid);
    } catch (err) {
      setApkFileName('');
      setApkMeta(null);
      setFormError(formatUploadError(err, 'Failed to upload APK file.'));
    } finally {
      setUploadingApk(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || uploadingIcon || uploadingBanner || uploadingApk) return;
    if (!apkMeta || !apkMeta.apkStorageId) {
      setFormError('Tafadhali upload faili halali ya APK kwanza kabla ya kuchapisha product hii.');
      return;
    }
    setSubmitting(true);
    setFormError('');
    try {
      const numericLocal = Math.max(0, Number(price) || 0);
      const rawUsd = currencyCode === 'USD' ? numericLocal : convertToUsd(numericLocal, currencyCode);
      const canonicalUsd =
        numericLocal > 0 ? Math.max(0.000001, Math.min(999, Number(rawUsd.toFixed(6)))) : 0;
      await onUploadApp({
        title: title.trim(),
        category,
        price: canonicalUsd,
        localPrice: numericLocal > 0 ? numericLocal : 0,
        localCurrency: numericLocal > 0 ? currencyCode : '',
        description: description.trim(),
        iconUrl: iconUrl.trim() || undefined,
        bannerUrl: bannerUrl.trim() || undefined,
        screenshots,
        featured,
        versionName: versionName.trim() || '1.0.0',
        versionCode: Math.max(1, Math.round(Number(versionCode) || 1)),
        minAndroid: minAndroid.trim() || '8.0+',
        ...(apkMeta || {}),
      });
      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        resetForm();
        onClose();
      }, 1200);
    } catch (err) {
      setFormError(formatUploadError(err, 'Unable to publish product. Check fields and try again.'));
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
        <div className="p-6 sm:p-8 rounded-2xl bg-[#13161D] border border-white/10 space-y-6 shadow-2xl min-w-0 overflow-hidden">
          <div className="flex items-center gap-4 border-b border-white/10 pb-5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
              <UploadCloud className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-white">Administrative APK & Product Upload Tower</h1>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                Upload new application packages, configure visual branding, set pricing, and publish directly
              </p>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-red-500/15 border border-red-500/35 flex items-start gap-3 text-red-200 text-xs font-medium min-w-0 w-full max-w-full overflow-hidden"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
              <div className="min-w-0 flex-1 max-h-36 overflow-y-auto break-words [overflow-wrap:anywhere] leading-relaxed">
                {formError}
              </div>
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
                        placeholder="0 (Free)"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-emerald-500 outline-none font-mono"
                      />
                      {Number(price) <= 0 ? (
                        <p className="text-[10px] text-emerald-400 mt-1">
                          Free download (leave blank or 0)
                        </p>
                      ) : currencyCode !== 'USD' ? (() => {
                        const previewUsd = convertToUsd(Number(price) || 0, currencyCode);
                        return (
                          <p className="text-[10px] text-emerald-400 mt-1 font-mono">
                            ≈ ${previewUsd.toFixed(previewUsd < 1 ? 4 : 2)} USD stored
                          </p>
                        );
                      })() : null}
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
                        <button
                          type="button"
                          onClick={() => setPickerTarget('icon')}
                          className="flex-1 py-3 px-3 rounded-xl border border-dashed border-white/20 hover:border-emerald-400/50 cursor-pointer bg-white/[0.02] text-center text-xs text-[#9CA3AF] hover:text-white transition-colors flex items-center justify-center gap-2"
                        >
                          <Upload className="w-4 h-4 text-emerald-400" />
                          <span>{iconUrl ? 'Change Icon (Gallery)' : 'Choose App Icon from Gallery'}</span>
                        </button>
                        {iconUrl && (
                          <div className="relative shrink-0">
                            <img
                              src={iconUrl}
                              alt="Icon"
                              referrerPolicy="no-referrer"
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
                            referrerPolicy="no-referrer"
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
                        <button
                          type="button"
                          onClick={() => setPickerTarget('banner')}
                          className="flex-1 py-3 px-3 rounded-xl border border-dashed border-white/20 hover:border-blue-400/50 cursor-pointer bg-white/[0.02] text-center text-xs text-[#9CA3AF] hover:text-white transition-colors flex items-center justify-center gap-2"
                        >
                          <Upload className="w-4 h-4 text-blue-400" />
                          <span>{bannerUrl ? 'Change Cover (Gallery)' : 'Choose Cover Artwork from Gallery'}</span>
                        </button>
                        {bannerUrl && (
                          <div className="relative shrink-0">
                            <img
                              src={bannerUrl}
                              alt="Banner"
                              referrerPolicy="no-referrer"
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
                            referrerPolicy="no-referrer"
                            className="w-16 h-10 rounded-lg object-cover border border-blue-500/40 shrink-0"
                          />
                        )}
                      </div>
                    )}
                  </div>

                  {/* Combined Live Store Card Preview (Cover + Icon) */}
                  {(iconUrl || bannerUrl || title) && (
                    <div className="rounded-xl overflow-hidden bg-[#1C2029] border border-white/10">
                      <div className="relative h-28 w-full bg-black/40 overflow-hidden">
                        {bannerUrl && !bannerBroken ? (
                          <img
                            src={bannerUrl}
                            alt="Cover preview"
                            referrerPolicy="no-referrer"
                            onError={() => setBannerBroken(true)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[11px] text-[#9CA3AF]">
                            {bannerBroken ? 'Cover failed to load — please re-upload' : 'Upload a cover banner to preview'}
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#1C2029]/95 via-transparent to-transparent pointer-events-none" />
                        <div className="absolute bottom-2.5 left-3 right-3 flex items-center gap-3">
                          <div className="w-11 h-11 rounded-xl overflow-hidden bg-[#0D0F13] border-2 border-[#1C2029] shadow-lg shrink-0">
                            {iconUrl && !iconBroken ? (
                              <img
                                src={iconUrl}
                                alt="Icon preview"
                                referrerPolicy="no-referrer"
                                onError={() => setIconBroken(true)}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-xs font-bold text-emerald-400">
                                {(title || 'A').slice(0, 2).toUpperCase()}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{title || 'App Preview'}</p>
                            <p className="text-[10px] text-[#D1D5DB] truncate">{category} • Store Card Preview</p>
                          </div>
                        </div>
                      </div>
                      {(iconBroken || bannerBroken) && (
                        <p className="px-3 py-1.5 text-[10px] text-amber-300 bg-amber-500/10 border-t border-amber-500/20">
                          Picha moja imeshindwa kupakia — jaribu ku-upload upya au weka link halali.
                        </p>
                      )}
                    </div>
                  )}

                  {/* App Preview Screenshots Section */}
                  <div className="p-4 rounded-xl bg-[#1C2029] border border-white/10 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-white">App Preview Screenshots ({screenshots.length}/8)</p>
                        <p className="text-[11px] text-[#9CA3AF]">
                          Picha zinazoonekana chini kwenye ukurasa wa app (Previews).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPickerTarget('screenshots')}
                        disabled={screenshots.length >= 8}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-semibold shrink-0 disabled:opacity-50"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Add Preview</span>
                      </button>
                    </div>
                    {screenshots.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {screenshots.map((shotUrl, idx) => (
                          <div
                            key={`${shotUrl}-${idx}`}
                            className="relative aspect-[16/10] rounded-xl overflow-hidden bg-black/40 border border-white/10"
                          >
                            {failedShots[shotUrl] ? (
                              <div className="w-full h-full flex items-center justify-center text-[10px] text-amber-300 px-2 text-center">
                                Failed to load
                              </div>
                            ) : (
                              <img
                                src={shotUrl}
                                alt={`Preview ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                onError={() => setFailedShots((prev) => ({ ...prev, [shotUrl]: true }))}
                                className="w-full h-full object-cover"
                              />
                            )}
                            <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-white">
                              #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => setScreenshots((prev) => prev.filter((_, i) => i !== idx))}
                              aria-label={`Remove preview ${idx + 1}`}
                              className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/80 hover:bg-red-500 text-white border border-white/20 flex items-center justify-center"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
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

      <ImagePickerSheet
        open={pickerTarget !== null}
        onClose={() => setPickerTarget(null)}
        title={
          pickerTarget === 'icon'
            ? 'Chagua App Icon'
            : pickerTarget === 'banner'
              ? 'Chagua Cover / Banner'
              : 'Ongeza App Preview Screenshots'
        }
        kind={
          pickerTarget === 'icon'
            ? 'icon'
            : pickerTarget === 'banner'
              ? 'banner'
              : 'screenshot'
        }
        multiple={pickerTarget === 'screenshots'}
        maxSelect={8}
        currentCount={screenshots.length}
        onSelect={(urls) => {
          if (pickerTarget === 'icon' && urls[0]) {
            setIconBroken(false);
            setIconUrl(urls[0]);
          } else if (pickerTarget === 'banner' && urls[0]) {
            setBannerBroken(false);
            setBannerUrl(urls[0]);
          } else if (pickerTarget === 'screenshots' && urls.length > 0) {
            setFailedShots((prev) => {
              const next = { ...prev };
              urls.forEach((u) => delete next[u]);
              return next;
            });
            setScreenshots((prev) => [...prev, ...urls].slice(0, 8));
          }
        }}
      />
    </div>
  );
}

