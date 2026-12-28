import React, { useState } from 'react';
import {
  Bell,
  MessageSquare,
  ShieldAlert,
  HardDrive,
  Users,
  CheckCircle2,
  X,
  ExternalLink,
  Sparkles,
  Inbox,
} from 'lucide-react';
import type { AppEntry, ReportItem, VipSupportTicket } from '../../types/marketplace';

interface AdminNotificationsModalProps {
  open: boolean;
  onClose: () => void;
  pendingApps: AppEntry[];
  reports: ReportItem[];
  supportTickets?: VipSupportTicket[];
  onNavigateTab: (tab: any) => void;
}

export function AdminNotificationsModal({
  open,
  onClose,
  pendingApps,
  reports,
  supportTickets = [],
  onNavigateTab,
}: AdminNotificationsModalProps) {
  const [activeTab, setActiveTab] = useState<'pending' | 'reports' | 'messages'>('pending');

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
      <div className="w-full max-w-2xl bg-[#13161D] border border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#0D0F13]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-500/20 border border-violet-500/30 flex items-center justify-center text-violet-400">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Arifa na Ujumbe wa Watumiaji</h2>
              <p className="text-xs text-[#9CA3AF]">
                Simamia maombi ya APK, ripoti, na jumbe kutoka kwa wateja
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-[#9CA3AF] hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 px-6 pt-4 border-b border-white/10 bg-[#0D0F13]/50">
          {[
            { id: 'pending', label: `Pending APKs (${pendingApps.length})`, Icon: HardDrive },
            { id: 'reports', label: `Reports & Safety (${reports.filter(r => r.status === 'open').length})`, Icon: ShieldAlert },
            { id: 'messages', label: `User Messages (${supportTickets.length})`, Icon: MessageSquare },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id as any)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                activeTab === id
                  ? 'bg-violet-600 text-white shadow-md'
                  : 'text-[#9CA3AF] hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {activeTab === 'pending' && (
            pendingApps.length === 0 ? (
              <div className="text-center py-12 text-[#9CA3AF] text-xs">
                Hakuna APK zinazosubiri ukaguzi kwa sasa.
              </div>
            ) : (
              pendingApps.map((app) => (
                <div
                  key={app.id}
                  className="p-4 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-black/60 overflow-hidden shrink-0 border border-white/10">
                      {app.iconUrl ? (
                        <img src={app.iconUrl} alt={app.title} className="w-full h-full object-cover" />
                      ) : (
                        <HardDrive className="w-5 h-5 text-emerald-400 m-auto mt-2" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{app.title}</p>
                      <p className="text-[11px] text-[#9CA3AF] truncate">
                        v{app.currentVersion || '1.0.0'} • {app.fileSizeLabel || '25 MB'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateTab('ai-supervisor');
                    }}
                    className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition-all shrink-0 flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Kagua kwa AI</span>
                  </button>
                </div>
              ))
            )
          )}

          {activeTab === 'reports' && (
            reports.length === 0 ? (
              <div className="text-center py-12 text-[#9CA3AF] text-xs">
                Hakuna ripoti au malalamiko mapya kutoka kwa watumiaji.
              </div>
            ) : (
              reports.map((r) => (
                <div
                  key={r.id}
                  className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-bold uppercase">
                      {r.reason}
                    </span>
                    <span className="text-[11px] text-[#9CA3AF]">Status: {r.status}</span>
                  </div>
                  <p className="text-xs text-white">{r.details || 'Hakuna maelezo ya ziada.'}</p>
                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateTab('safety');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-white font-medium"
                    >
                      Fungua Moderation
                    </button>
                  </div>
                </div>
              ))
            )
          )}

          {activeTab === 'messages' && (
            supportTickets.length === 0 ? (
              <div className="text-center py-12 text-[#9CA3AF] text-xs">
                Hakuna ujumbe mpya wa msaada au ticket kutoka kwa wateja.
              </div>
            ) : (
              supportTickets.map((t) => (
                <div
                  key={t.id}
                  className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">{t.subject || 'Ujumbe wa Mteja'}</span>
                    <span className="text-[11px] text-emerald-400 font-mono">{t.userEmail}</span>
                  </div>
                  <p className="text-xs text-[#D1D5DB]">{t.message}</p>
                </div>
              ))
            )
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-white/10 bg-[#0D0F13] flex justify-between items-center text-xs text-[#9CA3AF]">
          <span>Vortex Sentinel Arifa</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold"
          >
            Funga
          </button>
        </div>
      </div>
    </div>
  );
}
