import React, { useMemo, useState, useRef } from 'react';
import {
  ArrowLeft,
  Edit3,
  Check,
  Image as ImageIcon,
  Upload,
  Loader2,
  Eye,
  DollarSign,
  Tag,
  Layers,
  CheckCircle2,
  AlertTriangle,
  X,
} from 'lucide-react';
import type { AppEntry } from '../../types/marketplace';
import { uploadImageAsset } from '../../lib/api';
import { INITIAL_CATEGORIES } from '../../data/seedCatalog';
import {
  CURRENCY_MAP,
  convertFromUsd,
  convertToUsd,
  formatLocalMoney,
  type CurrencyCode,
} from '../../lib/platformSettings';
import { roundLocalPrice } from '../../lib/exchangeRates';
import { CustomSelect } from './CustomSelect';

interface ApkEditorModalProps {
  app: AppEntry | null;
  open: boolean;
  currencyCode?: CurrencyCode;
  onClose: () => void;
  onSaveApp: (updated: AppEntry) => Promise<void>;
}

function toValidStatus(status?: string): AppEntry['status'] {
  if (status === 'approved' || status === 'active') return 'approved';
  if (status === 'pending' || status === 'pending_review') return 'pending';
  if (status === 'rejected') return 'rejected';
  if (status === 'suspended' || status === 'deactivated' || status === 'out_of_market') {
    return 'suspended';
  }
  return 'approved';
}

export function ApkEditorModal({
  app,
  open,
  currencyCode = 'USD',
  onClose,
  onSaveApp,
}: ApkEditorModalProps) {
  const activeCurrency = CURRENCY_MAP[currencyCode] || CURRENCY_MAP.USD;
  const toLocalStr = (usd?: number) => {
    const val = Number(usd || 0);
    if (val <= 0) return '0';
    return String(roundLocalPrice(convertFromUsd(val, currencyCode), currencyCode));
  };

  const [title, setTitle] = useState(app?.title || '');
  const [price, setPrice] = useState(() => toLocalStr(app?.priceUsd));
  const [category, setCategory] = useState(app?.category || 'Tools');
  const [status, setStatus] = useState<AppEntry['status']>(toValidStatus(app?.status));
  const [description, setDescription] = useState(app?.description || '');
  const [version, setVersion] = useState(app?.currentVersion || '1.0.0');
  const [featured, setFeatured] = useState(Boolean(app?.featured));

  // Icon state
  const [iconUrl, setIconUrl] = useState(app?.iconUrl || '');
  const [iconMode, setIconMode] = useState<'upload' | 'link'>('upload');
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const iconInputRef = useRef<HTMLInputElement>(null);

  // Cover / Banner state
  const [bannerUrl, setBannerUrl] = useState(app?.bannerUrl || '');
  const [bannerMode, setBannerMode] = useState<'upload' | 'link'>('upload');
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const categoryOptions = useMemo(() => {
    const base = INITIAL_CATEGORIES.map((c) => ({ value: c.name, label: c.name }));
    if (category && !base.some((o) => o.value === category)) {
      return [{ value: category, label: category }, ...base];
    }
    return base;
  }, [category]);

  // Sync state if app or active currency changes
  React.useEffect(() => {
    if (app) {
      setTitle(app.title || '');
      const val = Number(app.priceUsd ?? 0);
      setPrice(val <= 0 ? '0' : String(roundLocalPrice(convertFromUsd(val, currencyCode), currencyCode)));
      setCategory(app.category || 'Tools');
      setStatus(toValidStatus(app.status));
      setDescription(app.description || '');
      setVersion(app.currentVersion || '1.0.0');
      setFeatured(Boolean(app.featured));
      setIconUrl(app.iconUrl || '');
      setBannerUrl(app.bannerUrl || '');
      setErrorMsg('');
      setSaveSuccess(false);
    }
  }, [app, currencyCode]);

  if (!open || !app) return null;

  const handleIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingIcon(true);
    setErrorMsg('');
    try {
      const res = await uploadImageAsset(file);
      setIconUrl(res.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload app icon.');
    } finally {
      setUploadingIcon(false);
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBanner(true);
    setErrorMsg('');
    try {
      const res = await uploadImageAsset(file);
      setBannerUrl(res.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload cover/banner.');
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (uploadingIcon || uploadingBanner) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const numericLocal = Math.max(0, Number(price) || 0);
      const canonicalUsd = currencyCode === 'USD' ? numericLocal : convertToUsd(numericLocal, currencyCode);
      await onSaveApp({
        ...app,
        title: title.trim(),
        priceUsd: canonicalUsd,
        category,
        status: toValidStatus(status),
        description: description.trim(),
        currentVersion: version.trim() || app.currentVersion,
        featured,
        iconUrl: iconUrl.trim(),
        bannerUrl: bannerUrl.trim(),
      });
      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
        onClose();
      }, 1000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save changes. Please retry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0D0F13] overflow-y-auto flex flex-col text-[#F3F4F6]">
      {/* Top Enterprise Full-Page Navigation Header */}
      <header className="sticky top-0 z-40 bg-[#0D0F13]/95 backdrop-blur-md border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Back</span>
            </button>
            <span className="font-bold text-white text-sm sm:text-base truncate">APK Editor</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-white/10 text-xs font-semibold text-[#9CA3AF] hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleSubmit()}
              disabled={saving || uploadingIcon || uploadingBanner}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-all shadow-lg shadow-emerald-500/20 disabled:opacity-60 whitespace-nowrap"
            >
              {saving || uploadingIcon || uploadingBanner ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Check className="w-4 h-4 shrink-0" />
              )}
              <span>{saveSuccess ? 'Saved!' : uploadingIcon || uploadingBanner ? 'Uploading...' : 'Save & Publish'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Full Page Body */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
        {/* Banner with App ID and quick status info */}
        <div className="p-4 rounded-2xl bg-[#13161D] border border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
              <Edit3 className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold text-white">{app.title}</h1>
                <span className="px-2 py-0.5 rounded-full bg-yellow-500/10 text-yellow-400 font-mono text-[11px] border border-yellow-500/20">
                  ID: {app.id}
                </span>
              </div>
              <p className="text-xs text-[#9CA3AF]">
                Developer UID: <span className="text-[#D1D5DB] font-mono">{app.developerId || 'Platform Admin'}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-[#9CA3AF]">Current State:</span>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                status === 'approved'
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : status === 'pending'
                  ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
                  : 'bg-red-500/15 text-red-400 border border-red-500/30'
              }`}
            >
              {status}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="p-4 rounded-xl bg-red-500/15 border border-red-500/35 flex items-center gap-3 text-red-300 text-xs font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {saveSuccess && (
          <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center gap-3 text-emerald-400 text-sm font-semibold">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            Taarifa za APK zimehifadhiwa kikamilifu kwenye catalog ya soko!
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Core Fields */}
          <div className="lg:col-span-7 space-y-6">
            <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-5 shadow-xl">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Tag className="w-4 h-4 text-emerald-400" />
                Product Information
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#D1D5DB] mb-1.5">
                    APK Title / App Name
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none transition-colors"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#D1D5DB] mb-1.5">
                      Price ({activeCurrency.code} — {activeCurrency.symbol})
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#9CA3AF] text-xs font-mono font-bold">
                        {activeCurrency.symbol}
                      </div>
                      <input
                        type="number"
                        step={activeCurrency.decimals === 0 ? '1' : '0.01'}
                        min="0"
                        required
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        className="w-full pl-12 pr-4 py-3 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-emerald-500 outline-none font-mono"
                      />
                    </div>
                    {currencyCode !== 'USD' && Number(price) > 0 && (
                      <p className="text-[10px] text-emerald-400 mt-1 font-mono">
                        ≈ ${convertToUsd(Number(price) || 0, currencyCode).toFixed(2)} USD stored (auto-converts for every user)
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#D1D5DB] mb-1.5">
                      Category
                    </label>
                    <CustomSelect
                      value={category}
                      onChange={setCategory}
                      options={categoryOptions}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#D1D5DB] mb-1.5">
                      Marketplace Status
                    </label>
                    <CustomSelect
                      value={status}
                      onChange={(val) => setStatus(toValidStatus(val))}
                      options={[
                        { value: 'approved', label: 'Approved (Live in Store)', badge: 'LIVE' },
                        { value: 'pending', label: 'Pending Review', badge: 'REV' },
                        { value: 'suspended', label: 'Suspended (Hidden)', badge: 'OFF' },
                        { value: 'rejected', label: 'Rejected', badge: 'REJ' },
                      ]}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#D1D5DB] mb-1.5">
                      Build Version
                    </label>
                    <input
                      type="text"
                      value={version}
                      onChange={(e) => setVersion(e.target.value)}
                      placeholder="e.g. 2.1.0"
                      className="w-full px-4 py-3 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-emerald-500 outline-none font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#D1D5DB] mb-1.5">
                    Description & Feature Highlights
                  </label>
                  <textarea
                    rows={5}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Weka maelezo kamili ya app na sifa zake..."
                    className="w-full px-4 py-3 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-emerald-500 outline-none leading-relaxed"
                  />
                </div>

                <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#1C2029] border border-white/10 cursor-pointer">
                  <div>
                    <span className="block text-xs font-semibold text-white">Featured in Home Spotlight</span>
                    <span className="block text-[11px] text-[#9CA3AF]">
                      Display this app&apos;s cover banner in the sliding hero showcase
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
            </div>

            {/* Quick Admin Actions Box */}
            <div className="p-5 sm:p-6 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 space-y-4">
              <div className="flex items-center gap-2.5 text-emerald-400">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-bold uppercase tracking-wider">Quick Admin Actions</h3>
              </div>
              <p className="text-xs text-[#9CA3AF]">
                Apply common status or pricing changes immediately before saving this listing.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setStatus('approved')}
                  className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Force Active
                </button>
                <button
                  type="button"
                  onClick={() => setPrice('0')}
                  className="px-3 py-2 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-400 hover:bg-blue-500/20 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                >
                  <DollarSign className="w-3.5 h-3.5" />
                  Make 100% Free
                </button>
                <button
                  type="button"
                  onClick={() => setStatus('suspended')}
                  className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 hover:bg-amber-500/20 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Suspend App
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Visual Assets & Live Preview */}
          <div className="lg:col-span-5 space-y-6">
            {/* App Icon Upload / URL */}
            <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4 shadow-xl">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-white flex items-center gap-2 uppercase tracking-wider">
                  <ImageIcon className="w-4 h-4 text-blue-400" />
                  App Icon Artwork
                </label>
                <div className="inline-flex p-0.5 bg-black/40 rounded-lg border border-white/10 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setIconMode('upload')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      iconMode === 'upload'
                        ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    Upload File
                  </button>
                  <button
                    type="button"
                    onClick={() => setIconMode('link')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      iconMode === 'link'
                        ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    Image Link
                  </button>
                </div>
              </div>

              {iconMode === 'upload' ? (
                <div className="space-y-3">
                  <input
                    ref={iconInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleIconUpload}
                    className="hidden"
                    id="edit-icon-file-input"
                  />
                  <label
                    htmlFor="edit-icon-file-input"
                    className="w-full py-4 px-4 rounded-xl border border-dashed border-white/20 hover:border-blue-400/50 cursor-pointer bg-white/[0.02] text-center text-xs text-[#9CA3AF] hover:text-white transition-colors flex flex-col items-center justify-center gap-2"
                  >
                    {uploadingIcon ? (
                      <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
                    ) : (
                      <Upload className="w-6 h-6 text-blue-400" />
                    )}
                    <span className="font-semibold">
                      {iconUrl ? 'Click to change App Icon file' : 'Click to upload Icon (PNG / WEBP)'}
                    </span>
                    <span className="text-[10px] text-[#6B7280]">Square 512x512 recommended</span>
                  </label>
                </div>
              ) : (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={iconUrl}
                    onChange={(e) => setIconUrl(e.target.value)}
                    placeholder="https://.../icon.png or /api/assets/..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-xs outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              )}

              {iconUrl && (
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black/30 border border-white/5">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={iconUrl}
                      alt="Icon Preview"
                      className="w-14 h-14 rounded-2xl object-cover border border-blue-500/40 shadow-md shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">Active Icon Preview</p>
                      <p className="text-[10px] text-[#9CA3AF] truncate font-mono">{iconUrl}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIconUrl('')}
                    aria-label="Remove icon"
                    className="p-1.5 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Cover / Banner Artwork Upload / URL */}
            <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4 shadow-xl">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-white flex items-center gap-2 uppercase tracking-wider">
                  <ImageIcon className="w-4 h-4 text-amber-400" />
                  Cover / Banner Artwork
                </label>
                <div className="inline-flex p-0.5 bg-black/40 rounded-lg border border-white/10 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setBannerMode('upload')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      bannerMode === 'upload'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    Upload File
                  </button>
                  <button
                    type="button"
                    onClick={() => setBannerMode('link')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      bannerMode === 'link'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    Image Link
                  </button>
                </div>
              </div>

              {bannerMode === 'upload' ? (
                <div className="space-y-3">
                  <input
                    ref={bannerInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleBannerUpload}
                    className="hidden"
                    id="edit-banner-file-input"
                  />
                  <label
                    htmlFor="edit-banner-file-input"
                    className="w-full py-4 px-4 rounded-xl border border-dashed border-white/20 hover:border-amber-400/50 cursor-pointer bg-white/[0.02] text-center text-xs text-[#9CA3AF] hover:text-white transition-colors flex flex-col items-center justify-center gap-2"
                  >
                    {uploadingBanner ? (
                      <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                    ) : (
                      <Upload className="w-6 h-6 text-amber-400" />
                    )}
                    <span className="font-semibold">
                      {bannerUrl ? 'Click to change Banner artwork' : 'Click to upload Cover / Banner (16:9)'}
                    </span>
                    <span className="text-[10px] text-[#6B7280]">1920x1080 or 1280x720 recommended</span>
                  </label>
                </div>
              ) : (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={bannerUrl}
                    onChange={(e) => setBannerUrl(e.target.value)}
                    placeholder="https://.../banner.jpg or /api/assets/..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-xs outline-none focus:border-amber-500 font-mono"
                  />
                </div>
              )}

              {bannerUrl && (
                <div className="rounded-xl overflow-hidden border border-amber-500/30 bg-black/40">
                  <img
                    src={bannerUrl}
                    alt="Banner Preview"
                    className="w-full h-32 object-cover"
                  />
                  <div className="p-2.5 flex items-center justify-between text-[11px] text-[#9CA3AF]">
                    <span>Cover Artwork Preview</span>
                    <button
                      type="button"
                      onClick={() => setBannerUrl('')}
                      className="text-red-400 hover:text-red-300 font-medium"
                    >
                      Remove Banner
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Live Store Card Preview */}
            <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4 shadow-xl">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Eye className="w-4 h-4 text-emerald-400" />
                Live Store Card Appearance
              </h3>
              <div className="p-4 rounded-xl bg-[#1C2029] border border-white/5 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-black/50 border border-white/10 shrink-0">
                    {iconUrl ? (
                      <img src={iconUrl} alt={title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs font-bold text-emerald-400">
                        {title[0] || 'A'}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-white truncate">{title || 'App Title'}</p>
                    <p className="text-xs text-[#9CA3AF] capitalize">{category} • v{version}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-bold text-emerald-400">
                      {Number(price) <= 0 ? 'FREE' : formatLocalMoney(Number(price) || 0, currencyCode)}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-[#9CA3AF] line-clamp-2 leading-relaxed">
                  {description || 'Hakuna maelezo yaliyowekwa bado.'}
                </p>
              </div>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
