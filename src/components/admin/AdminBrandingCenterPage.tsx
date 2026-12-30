import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Palette,
  RotateCcw,
  Save,
  Shield,
  ShieldAlert,
  Smartphone,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_ADMIN_APP_ICON,
  DEFAULT_ADMIN_APP_NAME,
  DEFAULT_ADMIN_APP_TAGLINE,
  DEFAULT_USER_APP_ICON,
  DEFAULT_USER_APP_NAME,
  DEFAULT_USER_APP_SHORT_NAME,
  DEFAULT_USER_APP_TAGLINE,
  type PlatformSettings,
} from '../../lib/platformSettings';
import { uploadImageAsset } from '../../lib/api';

interface AdminBrandingCenterPageProps {
  settings: PlatformSettings;
  saving: boolean;
  notice: string;
  error: string;
  onUpdateSetting: <K extends keyof PlatformSettings>(key: K, value: PlatformSettings[K]) => void;
  onSave: () => Promise<void>;
  onBack: () => void;
}

export function AdminBrandingCenterPage({
  settings,
  saving,
  notice,
  error,
  onUpdateSetting,
  onSave,
  onBack,
}: AdminBrandingCenterPageProps) {
  const userFileRef = useRef<HTMLInputElement>(null);
  const adminFileRef = useRef<HTMLInputElement>(null);
  const [uploadingTarget, setUploadingTarget] = useState<'user' | 'admin' | null>(null);
  const [uploadError, setUploadError] = useState('');

  const handleUploadIcon = async (target: 'user' | 'admin', file?: File | null) => {
    if (!file) return;
    setUploadingTarget(target);
    setUploadError('');
    try {
      const res = await uploadImageAsset(file, 'icon');
      if (target === 'user') {
        onUpdateSetting('userAppIconUrl', res.url);
      } else {
        onUpdateSetting('adminAppIconUrl', res.url);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload icon image.');
    } finally {
      setUploadingTarget(null);
      if (userFileRef.current) userFileRef.current.value = '';
      if (adminFileRef.current) adminFileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-[#D1D5DB] hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2 truncate">
              <Palette className="w-5 h-5 text-emerald-400 shrink-0" />
              Branding Center
            </h1>
            <p className="text-xs text-[#9CA3AF] truncate">
              Customize app names, taglines, splash wordmarks, and icons for both User App and Admin App
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={saving || uploadingTarget !== null}
          onClick={() => void onSave()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#0D0F13] text-xs font-bold transition-colors whitespace-nowrap shrink-0"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'Saving…' : 'Save Branding Changes'}</span>
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {(error || uploadError) && (
        <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/35 text-xs text-red-300 font-medium flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{uploadError || error}</span>
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={userFileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => void handleUploadIcon('user', e.target.files?.[0])}
      />
      <input
        ref={adminFileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => void handleUploadIcon('admin', e.target.files?.[0])}
      />

      {/* Side-by-Side Branding Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* PUBLIC MARKET APP (USER APP) */}
        <section className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-5">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                <Smartphone className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-white truncate">
                  Public Market App (User App)
                </h2>
                <p className="text-[11px] text-[#9CA3AF] truncate">
                  Updates storefront title, splash screen, side panel, and favicon
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onUpdateSetting('userAppName', DEFAULT_USER_APP_NAME);
                onUpdateSetting('userAppShortName', DEFAULT_USER_APP_SHORT_NAME);
                onUpdateSetting('userAppTagline', DEFAULT_USER_APP_TAGLINE);
                onUpdateSetting('userAppIconUrl', DEFAULT_USER_APP_ICON);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-[#D1D5DB] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Default</span>
            </button>
          </div>

          {/* Live Preview Card */}
          <div className="p-4 rounded-xl bg-[#0D0F13] border border-white/10 flex items-center gap-3.5">
            <img
              src={settings.userAppIconUrl || DEFAULT_USER_APP_ICON}
              alt={settings.userAppName}
              className="w-12 h-12 rounded-xl object-contain bg-[#161922] border border-white/10 p-1 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-white truncate">
                {settings.userAppName || DEFAULT_USER_APP_NAME}
              </p>
              <p className="text-[11px] text-emerald-400 font-mono uppercase tracking-wider truncate mt-0.5">
                {settings.userAppShortName || DEFAULT_USER_APP_SHORT_NAME} ·{' '}
                {settings.userAppTagline || DEFAULT_USER_APP_TAGLINE}
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <label className="block space-y-1.5 text-xs">
              <span className="font-semibold text-[#D1D5DB]">User App Name</span>
              <input
                type="text"
                maxLength={80}
                value={settings.userAppName}
                onChange={(e) => onUpdateSetting('userAppName', e.target.value)}
                placeholder={DEFAULT_USER_APP_NAME}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 focus:border-emerald-500 text-white text-xs outline-none"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-[#D1D5DB]">Splash Wordmark</span>
                <input
                  type="text"
                  maxLength={32}
                  value={settings.userAppShortName}
                  onChange={(e) => onUpdateSetting('userAppShortName', e.target.value)}
                  placeholder={DEFAULT_USER_APP_SHORT_NAME}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 focus:border-emerald-500 text-white text-xs uppercase outline-none"
                />
              </label>

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-[#D1D5DB]">Tagline / Subtitle</span>
                <input
                  type="text"
                  maxLength={80}
                  value={settings.userAppTagline}
                  onChange={(e) => onUpdateSetting('userAppTagline', e.target.value)}
                  placeholder={DEFAULT_USER_APP_TAGLINE}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 focus:border-emerald-500 text-white text-xs outline-none"
                />
              </label>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#D1D5DB]">User App Icon</span>
                <button
                  type="button"
                  disabled={uploadingTarget === 'user'}
                  onClick={() => userFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold disabled:opacity-60"
                >
                  {uploadingTarget === 'user' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingTarget === 'user' ? 'Uploading…' : 'Upload from Device'}</span>
                </button>
              </div>
              <input
                type="text"
                maxLength={500}
                value={settings.userAppIconUrl}
                onChange={(e) => onUpdateSetting('userAppIconUrl', e.target.value)}
                placeholder={DEFAULT_USER_APP_ICON}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 focus:border-emerald-500 text-white font-mono text-[11px] outline-none"
              />
            </div>
          </div>
        </section>

        {/* ADMIN CONSOLE APP (ADMIN APP) */}
        <section className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-5">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                <Shield className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-white truncate">
                  Admin Console App (Admin App)
                </h2>
                <p className="text-[11px] text-[#9CA3AF] truncate">
                  Updates Admin header, side drawer, sign-in screen, splash &amp; favicon
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onUpdateSetting('adminAppName', DEFAULT_ADMIN_APP_NAME);
                onUpdateSetting('adminAppTagline', DEFAULT_ADMIN_APP_TAGLINE);
                onUpdateSetting('adminAppIconUrl', DEFAULT_ADMIN_APP_ICON);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-[#D1D5DB] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Default</span>
            </button>
          </div>

          {/* Live Preview Card */}
          <div className="p-4 rounded-xl bg-[#0D0F13] border border-white/10 flex items-center gap-3.5">
            <img
              src={settings.adminAppIconUrl || DEFAULT_ADMIN_APP_ICON}
              alt={settings.adminAppName}
              className="w-12 h-12 rounded-xl object-contain bg-[#161922] border border-white/10 p-1 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-white truncate">
                {settings.adminAppName || DEFAULT_ADMIN_APP_NAME}
              </p>
              <p className="text-[11px] text-emerald-400 font-mono uppercase tracking-wider truncate mt-0.5">
                {settings.adminAppTagline || DEFAULT_ADMIN_APP_TAGLINE}
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <label className="block space-y-1.5 text-xs">
              <span className="font-semibold text-[#D1D5DB]">Admin App Name</span>
              <input
                type="text"
                maxLength={80}
                value={settings.adminAppName}
                onChange={(e) => onUpdateSetting('adminAppName', e.target.value)}
                placeholder={DEFAULT_ADMIN_APP_NAME}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 focus:border-emerald-500 text-white text-xs outline-none"
              />
            </label>

            <label className="block space-y-1.5 text-xs">
              <span className="font-semibold text-[#D1D5DB]">Admin Tagline / Sub-label</span>
              <input
                type="text"
                maxLength={80}
                value={settings.adminAppTagline}
                onChange={(e) => onUpdateSetting('adminAppTagline', e.target.value)}
                placeholder={DEFAULT_ADMIN_APP_TAGLINE}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 focus:border-emerald-500 text-white text-xs outline-none"
              />
            </label>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#D1D5DB]">Admin App Icon</span>
                <button
                  type="button"
                  disabled={uploadingTarget === 'admin'}
                  onClick={() => adminFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-[11px] font-semibold disabled:opacity-60"
                >
                  {uploadingTarget === 'admin' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingTarget === 'admin' ? 'Uploading…' : 'Upload from Device'}</span>
                </button>
              </div>
              <input
                type="text"
                maxLength={500}
                value={settings.adminAppIconUrl}
                onChange={(e) => onUpdateSetting('adminAppIconUrl', e.target.value)}
                placeholder={DEFAULT_ADMIN_APP_ICON}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/10 focus:border-emerald-500 text-white font-mono text-[11px] outline-none"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Save Action */}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving || uploadingTarget !== null}
          onClick={() => void onSave()}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#0D0F13] text-xs font-bold transition-colors whitespace-nowrap"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'Saving…' : 'Save Branding Changes'}</span>
        </button>
      </div>
    </div>
  );
}
