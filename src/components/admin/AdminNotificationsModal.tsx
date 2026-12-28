import React, { useState } from 'react';
import {
  Bell,
  MessageSquare,
  ShieldAlert,
  HardDrive,
  X,
  Sparkles,
  Send,
  CheckCheck,
  DollarSign,
} from 'lucide-react';
import type {
  AppEntry,
  ChatMessage,
  NotificationItem,
  RefundRequest,
  ReportItem,
  VipSupportTicket,
} from '../../types/marketplace';
import type { AdminTab } from './AdminHeader';

interface AdminNotificationsModalProps {
  open: boolean;
  onClose: () => void;
  pendingApps: AppEntry[];
  reports: ReportItem[];
  refundRequests?: RefundRequest[];
  supportTickets?: VipSupportTicket[];
  chatMessages?: ChatMessage[];
  notifications?: NotificationItem[];
  adminUid?: string;
  onNavigateTab: (tab: AdminTab) => void;
  onOpenAppHealthModal?: (app: AppEntry) => void;
  onMarkMessageRead?: (messageId: string) => Promise<void>;
  onReplyToUser?: (params: {
    recipientUid: string;
    recipientName: string;
    text: string;
  }) => Promise<void>;
}

export function AdminNotificationsModal({
  open,
  onClose,
  pendingApps,
  reports,
  refundRequests = [],
  supportTickets = [],
  chatMessages = [],
  notifications = [],
  adminUid = '',
  onNavigateTab,
  onOpenAppHealthModal,
  onMarkMessageRead,
  onReplyToUser,
}: AdminNotificationsModalProps) {
  const incomingChats = chatMessages
    .filter((m) => m.senderUid !== adminUid && m.senderRole !== 'admin')
    .slice()
    .reverse();

  const unreadChatsCount = incomingChats.filter((m) => !m.read).length;
  const openTicketsCount = supportTickets.filter((t) => t.status !== 'resolved').length;
  const openReportsCount = reports.filter((r) => r.status === 'open').length;
  const pendingRefundsCount = refundRequests.filter((r) => r.status === 'pending').length;

  const [activeTab, setActiveTab] = useState<'messages' | 'pending' | 'reports' | 'alerts'>(
    unreadChatsCount + openTicketsCount > 0 ? 'messages' : pendingApps.length > 0 ? 'pending' : 'messages'
  );
  const [replyingUid, setReplyingUid] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  if (!open) return null;

  const handleSendReply = async (recipientUid: string, recipientName: string) => {
    const clean = replyText.trim();
    if (!clean || !onReplyToUser || sendingReply) return;
    setSendingReply(true);
    try {
      await onReplyToUser({ recipientUid, recipientName, text: clean });
      setReplyText('');
      setReplyingUid(null);
    } finally {
      setSendingReply(false);
    }
  };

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
              <h2 className="text-base font-bold text-white">Arifa na Jumbe za Watumiaji</h2>
              <p className="text-xs text-[#9CA3AF]">
                Jumbe za wateja, maombi ya APK, ripoti, na arifa za mfumo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-[#9CA3AF] hover:text-white transition-colors"
            aria-label="Funga dirisha la arifa"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 px-6 pt-3 pb-3 border-b border-white/10 bg-[#0D0F13]/50 overflow-x-auto no-scrollbar">
          {[
            {
              id: 'messages',
              label: `Jumbe (${incomingChats.length + supportTickets.length})`,
              Icon: MessageSquare,
            },
            {
              id: 'pending',
              label: `Pending APKs (${pendingApps.length})`,
              Icon: HardDrive,
            },
            {
              id: 'reports',
              label: `Safety (${openReportsCount + pendingRefundsCount})`,
              Icon: ShieldAlert,
            },
            {
              id: 'alerts',
              label: `Arifa (${notifications.length})`,
              Icon: Bell,
            },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id as typeof activeTab)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                activeTab === id
                  ? 'bg-violet-600 text-white shadow-md'
                  : 'text-[#9CA3AF] hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {activeTab === 'messages' && (
            <>
              {incomingChats.length === 0 && supportTickets.length === 0 ? (
                <div className="text-center py-12 text-[#9CA3AF] text-xs">
                  Hakuna ujumbe mpya kutoka kwa watumiaji kwa sasa.
                </div>
              ) : (
                <>
                  {incomingChats.map((msg) => (
                    <div
                      key={msg.id}
                      className={`p-4 rounded-2xl border space-y-2.5 ${
                        msg.read
                          ? 'bg-black/30 border-white/10'
                          : 'bg-violet-950/25 border-violet-500/35'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white">{msg.senderName}</span>
                          <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] text-[#D1D5DB] uppercase">
                            {msg.senderRole}
                          </span>
                          {!msg.read && (
                            <span className="px-2 py-0.5 rounded-full bg-violet-500/25 text-violet-300 text-[10px] font-bold">
                              Mpya
                            </span>
                          )}
                        </div>
                        {msg.appTitle && (
                          <span className="text-[11px] text-emerald-400 font-medium">
                            App: {msg.appTitle}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-[#E5E7EB] leading-relaxed">{msg.text}</p>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        {!msg.read && onMarkMessageRead && (
                          <button
                            type="button"
                            onClick={() => void onMarkMessageRead(msg.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] text-[#D1D5DB]"
                          >
                            <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Imesomwa</span>
                          </button>
                        )}
                        {onReplyToUser && (
                          <button
                            type="button"
                            onClick={() =>
                              setReplyingUid((prev) =>
                                prev === msg.senderUid ? null : msg.senderUid
                              )
                            }
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-violet-600/25 hover:bg-violet-600 text-violet-200 hover:text-white text-[11px] font-semibold transition-colors"
                          >
                            <Send className="w-3 h-3" />
                            <span>Jibu</span>
                          </button>
                        )}
                      </div>

                      {replyingUid === msg.senderUid && onReplyToUser && (
                        <div className="pt-2 flex items-center gap-2">
                          <input
                            type="text"
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder={`Mjibu ${msg.senderName}...`}
                            className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white placeholder-[#6B7280] focus:outline-none focus:border-violet-500"
                          />
                          <button
                            type="button"
                            disabled={!replyText.trim() || sendingReply}
                            onClick={() => void handleSendReply(msg.senderUid, msg.senderName)}
                            className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-bold"
                          >
                            Tuma
                          </button>
                        </div>
                      )}
                    </div>
                  ))}

                  {supportTickets.map((t) => (
                    <div
                      key={t.id}
                      className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">
                          [VIP Support] {t.subject}
                        </span>
                        <span className="text-[11px] text-emerald-400 font-mono">
                          {t.displayName} • {t.userEmail}
                        </span>
                      </div>
                      <p className="text-xs text-[#D1D5DB]">{t.message}</p>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[10px] text-[#9CA3AF] uppercase">
                          Hali: {t.status}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigateTab('vip');
                          }}
                          className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] text-white font-semibold"
                        >
                          Fungua VIP Center
                        </button>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </>
          )}

          {activeTab === 'pending' &&
            (pendingApps.length === 0 ? (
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
                    <div className="w-10 h-10 rounded-xl bg-black/60 overflow-hidden shrink-0 border border-white/10 flex items-center justify-center">
                      {app.iconUrl ? (
                        <img src={app.iconUrl} alt={app.title} className="w-full h-full object-cover" />
                      ) : (
                        <HardDrive className="w-5 h-5 text-emerald-400" />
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
                      if (onOpenAppHealthModal) {
                        onOpenAppHealthModal(app);
                      } else {
                        onNavigateTab('ai-supervisor');
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition-all shrink-0 flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Kagua kwa AI</span>
                  </button>
                </div>
              ))
            ))}

          {activeTab === 'reports' &&
            (reports.length === 0 && refundRequests.length === 0 ? (
              <div className="text-center py-12 text-[#9CA3AF] text-xs">
                Hakuna ripoti au maombi ya refund kutoka kwa watumiaji.
              </div>
            ) : (
              <>
                {refundRequests
                  .filter((r) => r.status === 'pending')
                  .map((req) => (
                    <div
                      key={req.id}
                      className="p-4 rounded-2xl bg-amber-950/20 border border-amber-500/30 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold uppercase">
                          <DollarSign className="w-3 h-3" />
                          Refund Request
                        </span>
                        <span className="text-xs font-mono text-white">
                          ${req.amountUsd.toFixed(2)} USD
                        </span>
                      </div>
                      <p className="text-xs text-white font-semibold">{req.appTitle}</p>
                      <p className="text-xs text-[#D1D5DB]">{req.reason}</p>
                      <div className="pt-1 flex justify-end">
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
                  ))}

                {reports.map((r) => (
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
                    <div className="pt-1 flex justify-end">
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
                ))}
              </>
            ))}

          {activeTab === 'alerts' &&
            (notifications.length === 0 ? (
              <div className="text-center py-12 text-[#9CA3AF] text-xs">
                Hakuna arifa za mfumo kwa sasa.
              </div>
            ) : (
              notifications.slice(0, 30).map((n) => (
                <div
                  key={n.id}
                  className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{n.title}</span>
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] text-[#9CA3AF] uppercase">
                      {n.type}
                    </span>
                  </div>
                  <p className="text-xs text-[#D1D5DB]">{n.message}</p>
                </div>
              ))
            ))}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-white/10 bg-[#0D0F13] flex justify-between items-center text-xs text-[#9CA3AF]">
          <span>Vortex Sentinel Arifa Center</span>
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
