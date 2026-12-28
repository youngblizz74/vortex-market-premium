import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  Send,
  HardDrive,
  CheckCircle2,
  BellRing,
  Loader2,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import {
  fetchEmailProviderStatus,
  fetchPaymentGatewaysStatus,
  fetchStorageStatus,
} from '../../lib/api';
import {
  adminFetchUsers,
  fetchAllAppsForAdmin,
  fetchCategories,
} from '../../lib/marketplaceService';
import type { UserPrivate } from '../../types/marketplace';

interface AdminDiagnosticsTabProps {
  adminUser: UserPrivate | null;
  onRefresh: () => void;
}

interface DiagnosticCheckItem {
  id: string;
  timestamp: string;
  level: 'ok' | 'warning' | 'error';
  label: string;
  message: string;
}

export function AdminDiagnosticsTab({ adminUser, onRefresh }: AdminDiagnosticsTabProps) {
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [checks, setChecks] = useState<DiagnosticCheckItem[]>([]);

  const runLiveDiagnostics = useCallback(async () => {
    setCheckingHealth(true);
    setError('');
    const nowIso = new Date().toISOString();
    const results: DiagnosticCheckItem[] = [];

    try {
      const [healthRes, storageRes, gatewaysRes, emailRes] = await Promise.allSettled([
        fetch('/api/health').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))),
        fetchStorageStatus(),
        fetchPaymentGatewaysStatus(),
        fetchEmailProviderStatus(),
      ]);

      if (healthRes.status === 'fulfilled') {
        const h = healthRes.value as {
          status?: string;
          packagesAvailable?: number;
          uploadedPackagesCount?: number;
          uploadedAssetsCount?: number;
          persistenceMode?: string;
        };
        const mode = h.persistenceMode || 'unknown';
        results.push({
          id: 'api-health',
          timestamp: nowIso,
          level: h.status === 'ok' ? (mode === 'memory' ? 'warning' : 'ok') : 'error',
          label: 'Backend Server (/api/health)',
          message: `Status: ${h.status || 'unknown'} • APKs: ${h.uploadedPackagesCount ?? h.packagesAvailable ?? 0} • Images: ${h.uploadedAssetsCount ?? 0} • Server cache: ${mode}.`,
        });
      } else {
        results.push({
          id: 'api-health',
          timestamp: nowIso,
          level: 'error',
          label: 'Backend Server (/api/health)',
          message: `Unreachable: ${healthRes.reason instanceof Error ? healthRes.reason.message : 'Network error'}`,
        });
      }

      if (storageRes.status === 'fulfilled') {
        const s = storageRes.value;
        results.push({
          id: 'storage-vault',
          timestamp: s.checkedAt || nowIso,
          level: s.cloudBucketConfigured ? 'ok' : 'warning',
          label: `Storage Vault (${
            s.backend === 'multi_pool'
              ? 'Multi-Project Pool'
              : s.backend === 'gcs'
                ? 'Cloud Bucket'
                : 'Local Server Disk'
          })`,
          message: `${s.apkCount} APK(s) (${s.apkTotalLabel}) • ${s.assetCount} image asset(s) (${s.assetTotalLabel})${
            s.backend === 'multi_pool' && s.pool
              ? ` — ${s.pool.healthyNodeCount}/${s.pool.nodeCount} projects online (${s.pool.combinedFreeLabel} free of ${s.pool.combinedCapacityLabel}).`
              : s.cloudBucketConfigured
                ? ''
                : ' — Local disk only; configure STORAGE_NODE_* (or STORAGE_POOL_JSON) for persistent multi-project storage.'
          }`,
        });
      } else {
        results.push({
          id: 'storage-vault',
          timestamp: nowIso,
          level: 'warning',
          label: 'Storage Vault (/api/storage/status)',
          message: `Check failed: ${storageRes.reason instanceof Error ? storageRes.reason.message : 'Auth required'}`,
        });
      }

      if (gatewaysRes.status === 'fulfilled') {
        const g = gatewaysRes.value.gateways;
        results.push({
          id: 'payments-nexus',
          timestamp: nowIso,
          level: g.nexus?.live ? 'ok' : 'error',
          label: 'Payments & Alerts',
          message: `Nexus StunPay: ${g.nexus?.live ? 'LIVE' : 'OFF'} • Webhook: ${gatewaysRes.value.webhookConfigured ? 'Verified' : 'Optional'} • WhatsApp: ${g.whatsapp?.live ? `LIVE (${g.whatsapp.mode})` : 'OFF'}.`,
        });
      } else {
        results.push({
          id: 'payments-nexus',
          timestamp: nowIso,
          level: 'warning',
          label: 'Payments & Alerts',
          message: 'Could not read payment gateway status.',
        });
      }

      if (emailRes.status === 'fulfilled') {
        results.push({
          id: 'email-otp',
          timestamp: nowIso,
          level: emailRes.value.emailProviderConfigured ? 'ok' : 'warning',
          label: 'Admin OTP Email Service',
          message: emailRes.value.emailProviderConfigured
            ? `Configured via ${emailRes.value.provider.toUpperCase()}.`
            : 'No email provider configured.',
        });
      } else {
        results.push({
          id: 'email-otp',
          timestamp: nowIso,
          level: 'warning',
          label: 'Admin OTP Email Service',
          message: 'Could not verify email provider status.',
        });
      }

      setChecks(results);
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    void runLiveDiagnostics();
  }, [runLiveDiagnostics]);

  const handleSendVipBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminUser) return;
    setSendingBroadcast(true);
    setError('');
    setNotice('');

    try {
      const notifId = `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: 'broadcast',
        type: 'vip_offer',
        title: broadcastTitle.trim().slice(0, 100),
        message: broadcastMessage.trim().slice(0, 500),
        linkAppId: '',
        read: false,
        createdAt: serverTimestamp(),
      });

      setNotice('VIP Broadcast notification dispatched successfully to all users!');
      setBroadcastTitle('');
      setBroadcastMessage('');
      window.setTimeout(() => setNotice(''), 4000);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send VIP broadcast.');
    } finally {
      setSendingBroadcast(false);
    }
  };

  const handleTriggerAutoBackup = async () => {
    setBackingUp(true);
    setError('');
    try {
      const [apps, users, categories] = await Promise.all([
        fetchAllAppsForAdmin(),
        adminFetchUsers(),
        fetchCategories(),
      ]);
      const backupReport = {
        system: 'Vortex Premium Market',
        version: '2.5.0',
        exportedAt: new Date().toISOString(),
        counts: {
          apps: apps.length,
          users: users.length,
          categories: categories.length,
        },
        apps,
        categories,
        users: users.map((u) => ({
          uid: u.uid,
          email: u.email,
          role: u.role,
          displayName: u.displayName,
        })),
      };
      const dataStr =
        'data:text/json;charset=utf-8,' +
        encodeURIComponent(JSON.stringify(backupReport, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute(
        'download',
        `vortex_backup_${new Date().toISOString().slice(0, 10)}.json`
      );
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      setNotice(
        `Backup downloaded (${apps.length} apps, ${users.length} users, ${categories.length} categories).`
      );
      window.setTimeout(() => setNotice(''), 4500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header card */}
      <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/35 flex items-center justify-center text-indigo-400">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              System Diagnostics &amp; VIP Broadcasts
            </h2>
            <p className="text-xs text-[#9CA3AF]">
              Live server health, storage counts, Firestore backups, and VIP broadcast notifications.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={backingUp}
            onClick={() => void handleTriggerAutoBackup()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-300 text-xs font-semibold transition-colors disabled:opacity-60"
          >
            {backingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <HardDrive className="w-4 h-4" />}
            <span>{backingUp ? 'Exporting...' : 'Export Database Backup'}</span>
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
        <div className="p-4 rounded-xl bg-red-500/15 border border-red-500/35 text-xs text-red-300 font-medium flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* VIP Push Broadcast Form */}
        <div className="bg-[#13161D] border border-white/10 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center gap-2.5 border-b border-white/10 pb-3">
            <BellRing className="w-5 h-5 text-amber-400" />
            <h3 className="font-display text-sm font-semibold text-white">Send VIP Push Broadcast</h3>
          </div>

          <form onSubmit={handleSendVipBroadcast} className="space-y-3.5">
            <label className="block">
              <span className="text-xs text-[#9CA3AF]">Notification Title</span>
              <input
                type="text"
                required
                value={broadcastTitle}
                onChange={(e) => setBroadcastTitle(e.target.value)}
                placeholder="e.g. Exclusive VIP APK Drop"
                className="w-full mt-1 px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-amber-400 rounded-xl text-xs text-white outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs text-[#9CA3AF]">Message Content</span>
              <textarea
                required
                rows={3}
                value={broadcastMessage}
                onChange={(e) => setBroadcastMessage(e.target.value)}
                placeholder="Write announcement details for all VIP members..."
                className="w-full mt-1 px-3.5 py-2.5 bg-[#0D0F13] border border-white/10 focus:border-amber-400 rounded-xl text-xs text-white outline-none resize-none"
              />
            </label>

            <button
              type="submit"
              disabled={sendingBroadcast}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0D0F13] text-xs font-bold transition-colors disabled:opacity-60 shadow-lg"
            >
              <Send className="w-4 h-4" />
              <span>Broadcast to All VIP Members</span>
            </button>
          </form>
        </div>

        {/* Live Server & Storage Checks */}
        <div className="bg-[#13161D] border border-white/10 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              <h3 className="font-display text-sm font-semibold text-white">
                Live Server &amp; Storage Checks
              </h3>
            </div>
            <button
              type="button"
              disabled={checkingHealth}
              onClick={() => {
                void runLiveDiagnostics();
                onRefresh();
              }}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[#9CA3AF] hover:text-white disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${checkingHealth ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="space-y-2.5 max-h-[280px] overflow-y-auto no-scrollbar">
            {checkingHealth && checks.length === 0 ? (
              <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 text-xs text-[#9CA3AF] flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                <span>Checking live endpoints...</span>
              </div>
            ) : (
              checks.map((item) => {
                const badgeColor =
                  item.level === 'ok'
                    ? 'text-emerald-400'
                    : item.level === 'warning'
                    ? 'text-amber-300'
                    : 'text-red-400';
                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-white/[0.02] border border-white/5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#9CA3AF]">
                      <span className={`${badgeColor} uppercase font-bold`}>{item.level}</span>
                      <span>{new Date(item.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <p className="text-xs font-semibold text-white">{item.label}</p>
                    <p className="text-[11px] text-[#9CA3AF] font-mono break-words">{item.message}</p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
