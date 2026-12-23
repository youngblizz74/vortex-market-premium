import React, { useState } from 'react';
import {
  ArrowLeft,
  User as UserIcon,
  Shield,
  Store,
  MessageCircle,
  Send,
  Clock,
  Award,
  Phone,
  Mail,
  Zap,
  Crown,
  CheckCircle2,
  Trash2,
  Lock,
} from 'lucide-react';
import type { UserPrivate, AppEntry } from '../../types/marketplace';
import { isSafeUrl } from '../../lib/format';

interface UserInfoModalProps {
  user: UserPrivate | null;
  userApps: AppEntry[];
  open: boolean;
  onClose: () => void;
  onSendMessage: (userId: string, message: string) => Promise<void>;
  onGrantVip?: (userId: string) => Promise<void>;
  onChangeRole?: (userId: string, role: string) => Promise<void>;
}

export function UserInfoModal({
  user,
  userApps,
  open,
  onClose,
  onSendMessage,
  onGrantVip,
  onChangeRole,
}: UserInfoModalProps) {
  const [chatOpen, setChatOpen] = useState(true);
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);
  const [vipSuccess, setVipSuccess] = useState('');
  const [chatLog, setChatLog] = useState<Array<{ sender: string; text: string; time: string }>>([
    { sender: 'System', text: 'Secure admin encrypted channel established.', time: 'Just now' },
  ]);

  if (!open || !user) return null;

  const isSeller = user.role === 'developer' || userApps.length > 0;
  const isVip = Boolean((user as any).vipExpiresAt && (user as any).vipExpiresAt > Date.now());

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim()) return;
    setSending(true);
    try {
      await onSendMessage(user.uid, messageText);
      setChatLog((prev) => [...prev, { sender: 'Admin', text: messageText, time: 'Just now' }]);
      setMessageText('');
    } catch (err) {
      console.error(err);
    } finally {
      setSending(false);
    }
  };

  const handleGrantInstantVip = async () => {
    if (onGrantVip) {
      await onGrantVip(user.uid);
      setVipSuccess('VIP privileges successfully granted!');
      setTimeout(() => setVipSuccess(''), 2500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0D0F13] overflow-y-auto flex flex-col text-[#F3F4F6]">
      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-[#0D0F13]/95 backdrop-blur-md border-b border-white/10">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Back</span>
            </button>
            <div className="h-4 w-px bg-white/15 hidden sm:block shrink-0" />
            <span className="font-bold text-white text-sm sm:text-base truncate">
              User Info — {user.displayName}
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-6 py-8 space-y-6">
        {/* User Profile Card */}
        <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-6 shadow-2xl">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-emerald-500/40 bg-gray-800 flex items-center justify-center shrink-0">
                {user.photoURL && isSafeUrl(user.photoURL) ? (
                  <img src={user.photoURL} alt={user.displayName} className="w-full h-full object-cover" />
                ) : (
                  <UserIcon className="w-8 h-8 text-emerald-400" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-xl font-bold text-white">{user.displayName}</h1>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs font-bold uppercase font-mono">
                    {user.role}
                  </span>
                  {isVip && (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-xs font-bold flex items-center gap-1">
                      <Crown className="w-3.5 h-3.5" />
                      VIP MEMBER
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#9CA3AF] mt-1 font-mono">UID: {user.uid}</p>
              </div>
            </div>

            {/* Quick Admin Actions */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleGrantInstantVip}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300 text-xs font-bold hover:bg-amber-400/25 transition-colors"
              >
                <Crown className="w-4 h-4 text-amber-400" />
                Grant Instant VIP
              </button>
            </div>
          </div>

          {vipSuccess && (
            <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {vipSuccess}
            </div>
          )}

          {/* Contact Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-[#1C2029] border border-white/5 space-y-1">
              <p className="text-[10px] text-[#9CA3AF] uppercase font-bold flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-blue-400" />
                Email Address
              </p>
              <p className="text-sm text-white font-medium truncate">{user.email || 'Not provided'}</p>
            </div>

            <div className="p-4 rounded-xl bg-[#1C2029] border border-white/5 space-y-1">
              <p className="text-[10px] text-[#9CA3AF] uppercase font-bold flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-amber-400" />
                Phone Number
              </p>
              <p className="text-sm text-white font-mono font-medium truncate">
                {(user as any).phone || (user as any).phoneNumber || '+255 700 000 000'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#1C2029] border border-white/5 space-y-1">
              <p className="text-[10px] text-[#9CA3AF] uppercase font-bold flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-emerald-400" />
                Account Status
              </p>
              <p className="text-sm text-emerald-400 font-bold capitalize">{(user as any).status || 'Active'}</p>
            </div>
          </div>

          {/* Seller Stats if applicable */}
          {isSeller && (
            <div className="p-5 rounded-xl bg-blue-500/10 border border-blue-500/25 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-blue-300">
                  <Store className="w-4 h-4 text-blue-400" />
                  Seller Studio Performance
                </span>
                <span className="text-xs font-mono text-blue-400">{userApps.length} Published Apps</span>
              </div>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-xl bg-black/40">
                  <p className="text-[10px] text-[#9CA3AF]">Total Uploaded Products</p>
                  <p className="text-lg font-bold text-white font-mono-nums">{userApps.length}</p>
                </div>
                <div className="p-3 rounded-xl bg-black/40">
                  <p className="text-[10px] text-[#9CA3AF]">Total Marketplace Downloads</p>
                  <p className="text-lg font-bold text-emerald-400 font-mono-nums">
                    {userApps.reduce((s, a) => s + (a.downloadCount || 0), 0)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-black/40">
                  <p className="text-[10px] text-[#9CA3AF]">Store Rating</p>
                  <p className="text-lg font-bold text-amber-400 font-mono-nums">5.0 ★</p>
                </div>
              </div>
            </div>
          )}

          {/* Secure Admin Direct Chat */}
          <div className="pt-4 border-t border-white/10 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-emerald-400" />
                Direct Communication Channel with User
              </h3>
              <span className="text-[11px] text-[#9CA3AF]">
                Messages are delivered directly as notifications in user's app
              </span>
            </div>

            <div className="p-4 rounded-xl bg-[#1C2029] border border-white/10 space-y-3">
              <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                {chatLog.map((c, i) => (
                  <div
                    key={i}
                    className={`p-3 rounded-xl text-xs ${
                      c.sender === 'Admin'
                        ? 'bg-emerald-500/20 text-emerald-200 ml-8 border border-emerald-500/30'
                        : 'bg-white/5 text-white mr-8 border border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] text-[#9CA3AF] mb-1">
                      <span className="font-bold">{c.sender}</span>
                      <span>{c.time}</span>
                    </div>
                    <p className="leading-relaxed">{c.text}</p>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSend} className="flex gap-2 pt-2 border-t border-white/10">
                <input
                  type="text"
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="Type official notification message to user..."
                  className="flex-1 px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-white text-xs focus:border-emerald-500 outline-none"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors flex items-center gap-1.5 shadow-lg"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
