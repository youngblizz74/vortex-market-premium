import React, { useState } from 'react';
import { Download, Edit3, Trash2, RefreshCw, HardDrive, CheckCircle2, AlertTriangle, Upload, Loader2 } from 'lucide-react';
import type { AppEntry, UserPrivate } from '../../types/marketplace';
import { AppIcon } from '../AppIcon';
import { ImagePickerSheet } from '../ImagePickerSheet';
import { uploadImageAsset } from '../../lib/api';

interface AdminAppManagementTabProps {
  allApps: AppEntry[];
  users: UserPrivate[];
  currencyCode: string;
  onRefresh: () => void;
  onUpdateApp: (appId: string, title: string, iconUrl: string, bannerUrl: string) => Promise<void>;
  onDeleteApp: (appId: string) => Promise<void>;
}

function formatAdminMgmtError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown; operationType?: unknown; path?: unknown };
      const baseMsg = typeof parsed.error === 'string' && parsed.error.trim() ? parsed.error.trim() : fallback;
      const detail = [
        typeof parsed.operationType === 'string' ? parsed.operationType : '',
        typeof parsed.path === 'string' ? parsed.path : '',
      ].filter(Boolean).join(' · ');
      return detail ? `${baseMsg} (${detail})` : baseMsg;
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

export function AdminAppManagementTab({
  allApps,
  users,
  onRefresh,
  onUpdateApp,
  onDeleteApp,
}: AdminAppManagementTabProps) {
  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editIconUrl, setEditIconUrl] = useState('');
  const [editBannerUrl, setEditBannerUrl] = useState('');
  const [uploadingField, setUploadingField] = useState<'icon' | 'banner' | null>(null);
  const [pickerField, setPickerField] = useState<'icon' | 'banner' | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleStartEdit = (app: AppEntry) => {
    setEditingAppId(app.id);
    setEditTitle(app.title);
    setEditIconUrl(app.iconUrl || '');
    setEditBannerUrl(app.bannerUrl || '');
    setError('');
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'icon' | 'banner'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingField(field);
    setError('');
    try {
      const res = await uploadImageAsset(file, field);
      if (field === 'icon') setEditIconUrl(res.url);
      else setEditBannerUrl(res.url);
    } catch (err) {
      setError(formatAdminMgmtError(err, 'Failed to upload image.'));
    } finally {
      setUploadingField(null);
      e.target.value = '';
    }
  };

  const handleSaveEdit = async (appId: string) => {
    setBusy(true);
    setError('');
    try {
      await onUpdateApp(appId, editTitle.trim(), editIconUrl.trim(), editBannerUrl.trim());
      setNotice(`App successfully updated!`);
      setEditingAppId(null);
      window.setTimeout(() => setNotice(''), 3000);
      onRefresh();
    } catch (err) {
      setError(formatAdminMgmtError(err, 'Failed to update app details.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBackup = () => {
    try {
      const backupData = {
        appVersion: '2.5.0',
        exportedAt: new Date().toISOString(),
        totalApps: allApps.length,
        totalUsers: users.length,
        apps: allApps,
        users: users.map((u) => ({ uid: u.uid, email: u.email, role: u.role, displayName: u.displayName })),
      };
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(backupData, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', `vortex_market_backup_${new Date().toISOString().slice(0, 10)}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      setNotice('Database & App backup exported successfully as JSON.');
      window.setTimeout(() => setNotice(''), 4000);
    } catch (err) {
      setError('Failed to create backup.');
    }
  };

  const handleDeleteAppData = async (appId: string, title: string) => {
    setBusy(true);
    setConfirmDeleteId(null);
    try {
      await onDeleteApp(appId);
      setNotice(`App data for "${title}" deleted successfully.`);
      window.setTimeout(() => setNotice(''), 3500);
      onRefresh();
    } catch (err) {
      setError(formatAdminMgmtError(err, 'Failed to delete app data.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header card */}
      <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-white">App &amp; Data Management</h2>
              <p className="text-xs text-[#9CA3AF]">
                Edit app titles &amp; icons, generate database backups, and manage stored application data.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCreateBackup}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-400 text-xs font-semibold transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Create Backup (JSON)</span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[#D1D5DB] text-xs font-semibold transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 font-medium flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="w-full max-w-full min-w-0 overflow-hidden p-4 rounded-xl bg-red-500/15 border border-red-500/35 text-xs text-red-300 font-medium flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 max-h-36 overflow-y-auto break-words [overflow-wrap:anywhere] leading-relaxed">
            {error}
          </div>
        </div>
      )}

      {/* App List Table */}
      <div className="bg-[#13161D] border border-white/10 rounded-2xl overflow-hidden shadow-xl">
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-white">
            Marketplace Apps Registry ({allApps.length})
          </h3>
          <span className="text-[11px] text-[#9CA3AF]">Editable metadata &amp; data deletion</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-[11px] font-mono text-[#9CA3AF] bg-white/[0.02]">
                <th className="py-3 px-4">Application</th>
                <th className="py-3 px-4">Package Name</th>
                <th className="py-3 px-4">Developer</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {allApps.map((app) => {
                const isEditing = editingAppId === app.id;
                return (
                  <tr key={app.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 px-4">
                      {isEditing ? (
                        <div className="space-y-2 max-w-sm">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            placeholder="App Title"
                            className="w-full px-3 py-1.5 bg-[#0D0F13] border border-emerald-400/50 rounded-lg text-white text-xs outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editIconUrl}
                              onChange={(e) => setEditIconUrl(e.target.value)}
                              placeholder="Icon URL (https://...)"
                              className="flex-1 min-w-0 px-3 py-1.5 bg-[#0D0F13] border border-white/15 rounded-lg text-white text-xs outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setPickerField('icon')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] text-white cursor-pointer shrink-0"
                            >
                              {uploadingField === 'icon' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                              <span>Icon</span>
                            </button>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editBannerUrl}
                              onChange={(e) => setEditBannerUrl(e.target.value)}
                              placeholder="Cover Banner URL (https://...)"
                              className="flex-1 min-w-0 px-3 py-1.5 bg-[#0D0F13] border border-white/15 rounded-lg text-white text-xs outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setPickerField('banner')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] text-white cursor-pointer shrink-0"
                            >
                              {uploadingField === 'banner' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                              <span>Cover</span>
                            </button>
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <AppIcon appId={app.id} title={editTitle || app.title} iconUrl={editIconUrl} size="sm" className="!w-9 !h-9 !rounded-xl shrink-0" />
                            {editBannerUrl ? (
                              <img
                                src={editBannerUrl}
                                alt="Cover preview"
                                referrerPolicy="no-referrer"
                                className="h-9 w-16 rounded-lg object-cover border border-white/15 bg-black/40"
                              />
                            ) : (
                              <span className="text-[10px] text-[#9CA3AF]">No cover set</span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3">
                          <AppIcon
                            appId={app.id}
                            title={app.title}
                            iconUrl={app.iconUrl}
                            size="sm"
                            className="!w-9 !h-9 !rounded-xl shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate">{app.title}</p>
                            <p className="text-[10px] text-[#9CA3AF] truncate">{app.category} • v{app.currentVersion}</p>
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#9CA3AF]">{app.packageName}</td>
                    <td className="py-3 px-4 text-[#D1D5DB]">{app.developerName}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          app.status === 'approved'
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : app.status === 'pending'
                            ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                            : 'bg-red-500/15 text-red-400 border border-red-500/30'
                        }`}
                      >
                        {app.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isEditing ? (
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSaveEdit(app.id)}
                            className="px-3 py-1 rounded-lg bg-emerald-500 text-[#0D0F13] text-xs font-bold hover:bg-emerald-400"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingAppId(null)}
                            className="px-3 py-1 rounded-lg bg-white/10 text-white text-xs hover:bg-white/15"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : confirmDeleteId === app.id ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteAppData(app.id, app.title)}
                            className="px-2.5 py-1 rounded-lg bg-red-500 text-white text-[11px] font-bold hover:bg-red-400 disabled:opacity-60"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 rounded-lg bg-white/10 text-white text-[11px] hover:bg-white/15"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(app)}
                            title="Edit App Title & Icon"
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-400 transition-colors"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(app.id)}
                            title="Delete App Data"
                            className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ImagePickerSheet
        open={pickerField !== null}
        onClose={() => setPickerField(null)}
        title={pickerField === 'icon' ? 'Chagua App Icon' : 'Chagua Cover / Banner'}
        kind={pickerField === 'icon' ? 'icon' : 'banner'}
        onSelect={(urls) => {
          if (urls[0]) {
            if (pickerField === 'icon') setEditIconUrl(urls[0]);
            if (pickerField === 'banner') setEditBannerUrl(urls[0]);
          }
        }}
      />
    </div>
  );
}
