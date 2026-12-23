import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronLeft,
  Lock,
  Megaphone,
  MessageSquare,
  Send,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import type { ChatMessage, DeveloperProfile, UserPrivate } from '../../types/marketplace';
import {
  markChatMessageAsRead,
  sendChatMessage,
  subscribeToUserMessages,
} from '../../lib/chatService';

interface InAppChatModalProps {
  currentUser: UserPrivate | null;
  isAdmin: boolean;
  developers?: DeveloperProfile[];
  onClose: () => void;
  onRequestAuth: () => void;
  initialAppId?: string;
  initialAppTitle?: string;
  initialRecipientUid?: string;
  initialRecipientName?: string;
}

type ChatChannel = 'support' | 'sellers' | 'broadcasts';

interface ConversationThread {
  partnerUid: string;
  partnerName: string;
  partnerRole: 'buyer' | 'seller' | 'admin';
  appId?: string;
  appTitle?: string;
  lastText: string;
  lastTimeMs: number;
  unreadCount: number;
}

function getMsgMs(raw: unknown): number {
  const ts = raw as { toMillis?: () => number } | Date | number | undefined;
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'number') return ts;
  return Date.now();
}

function isBroadcastMsg(m: ChatMessage): boolean {
  return m.recipientUid === 'all' || m.conversationId === 'broadcast';
}

function isSupportMsg(m: ChatMessage): boolean {
  if (isBroadcastMsg(m)) return false;
  if (m.conversationId?.startsWith('support_')) return true;
  if (m.conversationId?.startsWith('seller_')) return false;
  if (m.appId) return false;
  return m.recipientUid === 'admin' || m.senderRole === 'admin';
}

function isSellerMsg(m: ChatMessage): boolean {
  if (isBroadcastMsg(m)) return false;
  if (isSupportMsg(m)) return false;
  return m.recipientUid !== 'sellers_channel';
}

export function InAppChatModal({
  currentUser,
  isAdmin,
  developers = [],
  onClose,
  onRequestAuth,
  initialAppId,
  initialAppTitle,
  initialRecipientUid,
  initialRecipientName,
}: InAppChatModalProps) {
  const hasExplicitDeveloperTarget = Boolean(
    initialRecipientUid && initialRecipientUid !== 'admin'
  );
  const [activeChannel, setActiveChannel] = useState<ChatChannel>(
    hasExplicitDeveloperTarget ? 'sellers' : 'support'
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [selectedSupportUid, setSelectedSupportUid] = useState<string>('');
  const [selectedSellerPartner, setSelectedSellerPartner] = useState<{
    uid: string;
    name: string;
    appId?: string;
    appTitle?: string;
  } | null>(() =>
    hasExplicitDeveloperTarget && initialRecipientUid
      ? {
          uid: initialRecipientUid,
          name: initialRecipientName || 'Developer Studio',
          appId: initialAppId,
          appTitle: initialAppTitle,
        }
      : null
  );
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(
    !isAdmin || hasExplicitDeveloperTarget
  );
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const markedReadIdsRef = useRef<Set<string>>(new Set());

  // Sync if opened with a specific app/developer target
  useEffect(() => {
    if (initialRecipientUid && initialRecipientUid !== 'admin') {
      setActiveChannel('sellers');
      setSelectedSellerPartner({
        uid: initialRecipientUid,
        name: initialRecipientName || 'Developer Studio',
        appId: initialAppId,
        appTitle: initialAppTitle,
      });
      setMobileShowThread(true);
    } else {
      setActiveChannel('support');
      setMobileShowThread(!isAdmin);
    }
  }, [initialAppId, initialAppTitle, initialRecipientName, initialRecipientUid, isAdmin]);

  // Real-time Firestore message stream
  useEffect(() => {
    if (!currentUser) return;
    const unsub = subscribeToUserMessages(currentUser.uid, isAdmin, (allMsgs) => {
      setMessages(allMsgs);
    });
    return () => unsub();
  }, [currentUser, isAdmin]);

  // Admin: Support conversation threads grouped by user
  const supportThreads = useMemo<ConversationThread[]>(() => {
    if (!currentUser || !isAdmin) return [];
    const byPartner = new Map<string, ConversationThread>();

    for (const m of messages) {
      if (!isSupportMsg(m)) continue;
      let partnerUid = '';
      let partnerName = '';
      if (m.conversationId?.startsWith('support_')) {
        partnerUid = m.conversationId.replace(/^support_/, '');
      }
      if (!partnerUid || partnerUid === 'admin') {
        partnerUid =
          m.senderRole === 'admin' || m.senderUid === currentUser.uid
            ? m.recipientUid
            : m.senderUid;
      }
      if (!partnerUid || partnerUid === 'admin' || partnerUid === currentUser.uid) continue;

      if (m.senderUid === partnerUid) {
        partnerName = m.senderName || 'User';
      } else {
        partnerName =
          m.recipientName && m.recipientName !== 'Support Desk' ? m.recipientName : 'User';
      }

      const msgMs = getMsgMs(m.createdAt);
      const isUnread = !m.read && m.senderUid === partnerUid;
      const existing = byPartner.get(partnerUid);
      if (!existing) {
        byPartner.set(partnerUid, {
          partnerUid,
          partnerName,
          partnerRole: m.senderRole === 'seller' ? 'seller' : 'buyer',
          lastText: m.text,
          lastTimeMs: msgMs,
          unreadCount: isUnread ? 1 : 0,
        });
      } else {
        if (partnerName && partnerName !== 'User') existing.partnerName = partnerName;
        if (msgMs >= existing.lastTimeMs) {
          existing.lastText = m.text;
          existing.lastTimeMs = msgMs;
        }
        if (isUnread) existing.unreadCount += 1;
      }
    }

    return Array.from(byPartner.values()).sort((a, b) => b.lastTimeMs - a.lastTimeMs);
  }, [currentUser, isAdmin, messages]);

  useEffect(() => {
    if (isAdmin && activeChannel === 'support' && !selectedSupportUid && supportThreads.length > 0) {
      setSelectedSupportUid(supportThreads[0].partnerUid);
    }
  }, [activeChannel, isAdmin, selectedSupportUid, supportThreads]);

  // Seller threads (used when Admin inspects or when opened via App Detail)
  const sellerThreads = useMemo<ConversationThread[]>(() => {
    if (!currentUser) return [];
    const byPartner = new Map<string, ConversationThread>();

    for (const m of messages) {
      if (!isSellerMsg(m)) continue;
      const iAmSender = m.senderUid === currentUser.uid;
      const partnerUid = iAmSender ? m.recipientUid : m.senderUid;
      if (!partnerUid || partnerUid === 'admin' || partnerUid === currentUser.uid) continue;

      const partnerName = iAmSender
        ? m.recipientName || 'Developer Studio'
        : m.senderName || 'Marketplace User';
      const msgMs = getMsgMs(m.createdAt);
      const isUnread = !m.read && m.recipientUid === currentUser.uid;
      const existing = byPartner.get(partnerUid);

      if (!existing) {
        byPartner.set(partnerUid, {
          partnerUid,
          partnerName,
          partnerRole: iAmSender ? 'seller' : m.senderRole,
          appId: m.appId,
          appTitle: m.appTitle,
          lastText: m.text,
          lastTimeMs: msgMs,
          unreadCount: isUnread ? 1 : 0,
        });
      } else {
        if (msgMs >= existing.lastTimeMs) {
          existing.lastText = m.text;
          existing.lastTimeMs = msgMs;
          if (m.appId) existing.appId = m.appId;
          if (m.appTitle) existing.appTitle = m.appTitle;
        }
        if (isUnread) existing.unreadCount += 1;
      }
    }

    return Array.from(byPartner.values()).sort((a, b) => b.lastTimeMs - a.lastTimeMs);
  }, [currentUser, messages]);

  const unreadCounts = useMemo(() => {
    if (!currentUser) return { support: 0, sellers: 0, broadcasts: 0 };
    let support = 0;
    let sellers = 0;
    let broadcasts = 0;
    for (const m of messages) {
      if (m.read) continue;
      if (isBroadcastMsg(m) && m.senderUid !== currentUser.uid) {
        broadcasts += 1;
      } else if (isSupportMsg(m)) {
        if (isAdmin ? m.senderUid !== currentUser.uid : m.recipientUid === currentUser.uid) {
          support += 1;
        }
      } else if (isSellerMsg(m) && m.recipientUid === currentUser.uid) {
        sellers += 1;
      }
    }
    return { support, sellers, broadcasts };
  }, [currentUser, isAdmin, messages]);

  // Visible messages for active direct thread
  const visibleMessages = useMemo(() => {
    if (!currentUser) return [];

    if (activeChannel === 'broadcasts') {
      return messages.filter(isBroadcastMsg);
    }

    if (activeChannel === 'sellers' && selectedSellerPartner) {
      const targetUid = selectedSellerPartner.uid;
      return messages.filter(
        (m) =>
          isSellerMsg(m) &&
          ((m.senderUid === currentUser.uid && m.recipientUid === targetUid) ||
            (m.senderUid === targetUid && m.recipientUid === currentUser.uid))
      );
    }

    // Direct Support Desk (User <-> Admin)
    if (isAdmin) {
      if (!selectedSupportUid) return [];
      return messages.filter((m) => {
        if (!isSupportMsg(m)) return false;
        if (m.conversationId === `support_${selectedSupportUid}`) return true;
        return (
          (m.senderUid === selectedSupportUid && m.recipientUid === 'admin') ||
          (m.senderUid === currentUser.uid && m.recipientUid === selectedSupportUid)
        );
      });
    }

    return messages.filter((m) => {
      if (!isSupportMsg(m)) return false;
      return (
        m.conversationId === `support_${currentUser.uid}` ||
        (m.senderUid === currentUser.uid && m.recipientUid === 'admin') ||
        (m.senderRole === 'admin' && m.recipientUid === currentUser.uid)
      );
    });
  }, [activeChannel, currentUser, isAdmin, messages, selectedSellerPartner, selectedSupportUid]);

  // Mark incoming messages read + auto-scroll
  useEffect(() => {
    if (!currentUser || visibleMessages.length === 0) return;

    visibleMessages.forEach((m) => {
      const canMarkRead =
        !m.read &&
        !markedReadIdsRef.current.has(m.id) &&
        (m.recipientUid === currentUser.uid || (isAdmin && m.recipientUid === 'admin'));
      if (canMarkRead) {
        markedReadIdsRef.current.add(m.id);
        void markChatMessageAsRead(m.id);
      }
    });

    const timer = window.setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [currentUser, isAdmin, visibleMessages]);

  const activeSupportPartner = supportThreads.find((t) => t.partnerUid === selectedSupportUid);

  const canSendInCurrentView =
    Boolean(currentUser) &&
    (activeChannel === 'broadcasts'
      ? isAdmin
      : activeChannel === 'sellers'
      ? Boolean(selectedSellerPartner?.uid)
      : !isAdmin || Boolean(selectedSupportUid));

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;

    if (!currentUser) {
      onRequestAuth();
      return;
    }

    setSendError('');

    let recipientUid = '';
    let recipientName = '';
    let conversationId = '';
    let appId: string | undefined;
    let appTitle: string | undefined;

    if (activeChannel === 'broadcasts') {
      if (!isAdmin) {
        setSendError('Only administrators can post broadcast notices.');
        return;
      }
      recipientUid = 'all';
      recipientName = 'All Users';
      conversationId = 'broadcast';
    } else if (activeChannel === 'sellers' && selectedSellerPartner) {
      recipientUid = selectedSellerPartner.uid;
      recipientName = selectedSellerPartner.name;
      conversationId = `seller_${[currentUser.uid, recipientUid].sort().join('_')}`;
      appId = selectedSellerPartner.appId;
      appTitle = selectedSellerPartner.appTitle;
    } else if (isAdmin) {
      if (!selectedSupportUid) {
        setSendError('Select a user inquiry from the left sidebar to reply.');
        return;
      }
      recipientUid = selectedSupportUid;
      recipientName = activeSupportPartner?.partnerName || 'User';
      conversationId = `support_${selectedSupportUid}`;
    } else {
      // Regular user -> goes DIRECTLY to Admin Support Desk
      recipientUid = 'admin';
      recipientName = 'Admin Support';
      conversationId = `support_${currentUser.uid}`;
    }

    setSending(true);
    try {
      const role: ChatMessage['senderRole'] = isAdmin
        ? 'admin'
        : currentUser.role === 'developer'
        ? 'seller'
        : 'buyer';

      await sendChatMessage({
        senderUid: currentUser.uid,
        senderName: currentUser.displayName || currentUser.username || 'User',
        senderRole: role,
        recipientUid,
        recipientName,
        conversationId,
        text: trimmed,
        appId,
        appTitle,
        encrypted: true,
      });

      setInputText('');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Message transmission failed.');
    } finally {
      setSending(false);
    }
  };

  const formatTimestamp = (raw: unknown) => {
    const ms = getMsgMs(raw);
    if (!ms) return 'Now';
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  // Non-admin general chat opens straight into Direct Admin Support (single clean window, no channel picker clutter)
  const showSidebar = isAdmin || (hasExplicitDeveloperTarget && sellerThreads.length > 0);

  const headerTitle =
    activeChannel === 'broadcasts'
      ? 'Broadcast Announcements'
      : activeChannel === 'sellers' && selectedSellerPartner
      ? selectedSellerPartner.appTitle
        ? `${selectedSellerPartner.name} · ${selectedSellerPartner.appTitle}`
        : selectedSellerPartner.name
      : isAdmin
      ? activeSupportPartner
        ? `Support · ${activeSupportPartner.partnerName}`
        : 'Admin Support Inbox'
      : 'Direct Admin Support';

  const headerSubtitle =
    activeChannel === 'broadcasts'
      ? 'Official announcements from Vortex administrators'
      : activeChannel === 'sellers' && selectedSellerPartner
      ? 'Direct message with app publisher'
      : isAdmin
      ? activeSupportPartner
        ? 'Replying directly to user support inbox'
        : 'Choose a user conversation on the left to reply'
      : 'Your messages go directly to our Admin Support team';

  // Keep unused developers prop check harmless if not used outside seller picker
  const extraDevelopersCount = developers.length;

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-[#090A0F] text-[#F3F4F6] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Direct Admin Support Chat"
    >
      {/* Top Header Row */}
      <div className="shrink-0 flex items-center justify-between px-4 sm:px-8 py-3.5 bg-[#11131B] border-b border-white/10">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-[#9CA3AF] hover:text-white bg-white/5 hover:bg-white/10 rounded-xl transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
          Back to Market
        </button>

        <div className="hidden sm:flex items-center gap-2 text-xs text-[#9CA3AF]">
          <Lock className="w-3.5 h-3.5 text-[#10B981]" />
          <span className="font-medium text-[#D1D5DB]">
            {activeChannel === 'sellers' && selectedSellerPartner
              ? 'Direct Publisher Chat'
              : 'Direct Support Desk'}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close chat"
          className="p-2 text-[#9CA3AF] hover:text-white rounded-xl hover:bg-white/5 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Body */}
      <div
        className={`flex-1 min-h-0 w-full mx-auto flex flex-col md:flex-row overflow-hidden p-3 sm:p-6 gap-4 ${
          showSidebar ? 'max-w-6xl' : 'max-w-3xl'
        }`}
      >
        {/* Admin Sidebar (User Support Threads + Broadcasts) */}
        {showSidebar && (
          <aside
            className={`w-full md:w-80 shrink-0 flex flex-col gap-3 rounded-2xl bg-[#13161F] border border-white/10 p-3.5 overflow-hidden ${
              mobileShowThread ? 'hidden md:flex' : 'flex flex-1 md:flex-initial'
            }`}
          >
            {isAdmin && (
              <div className="space-y-1.5 shrink-0">
                <p className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wider px-2 pb-0.5">
                  Admin Desk
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setActiveChannel('support');
                    setSendError('');
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl text-left text-xs transition-colors ${
                    activeChannel === 'support'
                      ? 'bg-[#10B981]/15 border border-[#10B981]/35 text-[#34D399] font-semibold'
                      : 'text-[#9CA3AF] hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ShieldCheck className="w-4 h-4 shrink-0 text-[#10B981]" />
                    <span className="truncate">Direct Support Inquiries</span>
                  </span>
                  {unreadCounts.support > 0 && (
                    <span className="text-[11px] font-mono-nums font-bold text-[#34D399] shrink-0">
                      {unreadCounts.support}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveChannel('broadcasts');
                    setSendError('');
                    setMobileShowThread(true);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl text-left text-xs transition-colors ${
                    activeChannel === 'broadcasts'
                      ? 'bg-amber-500/15 border border-amber-500/35 text-amber-300 font-semibold'
                      : 'text-[#9CA3AF] hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Megaphone className="w-4 h-4 shrink-0 text-amber-400" />
                    <span className="truncate">Broadcast Alerts</span>
                  </span>
                </button>
              </div>
            )}

            {currentUser && activeChannel === 'support' && isAdmin && (
              <div className="flex-1 min-h-0 flex flex-col border-t border-white/[0.08] pt-3">
                <p className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wider px-2 pb-2">
                  Users ({supportThreads.length})
                </p>
                <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
                  {supportThreads.length === 0 ? (
                    <p className="px-2 py-4 text-xs text-[#7E8696]">
                      No support messages from users yet.
                    </p>
                  ) : (
                    supportThreads.map((thread) => {
                      const active = selectedSupportUid === thread.partnerUid;
                      return (
                        <button
                          key={thread.partnerUid}
                          type="button"
                          onClick={() => {
                            setSelectedSupportUid(thread.partnerUid);
                            setMobileShowThread(true);
                            setSendError('');
                          }}
                          className={`w-full p-2.5 rounded-xl text-left transition-colors ${
                            active
                              ? 'bg-white/[0.08] border border-white/15'
                              : 'hover:bg-white/[0.04] border border-transparent'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-white truncate">
                              {thread.partnerName}
                            </span>
                            {thread.unreadCount > 0 && (
                              <span className="text-[10px] font-mono-nums font-bold text-[#34D399] shrink-0">
                                {thread.unreadCount} new
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#9CA3AF] truncate mt-0.5">
                            {thread.lastText}
                          </p>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {activeChannel === 'sellers' && sellerThreads.length > 0 && (
              <div className="flex-1 min-h-0 flex flex-col border-t border-white/[0.08] pt-3">
                <p className="text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wider px-2 pb-2">
                  Publisher Threads ({sellerThreads.length})
                </p>
                <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
                  {sellerThreads.map((thread) => (
                    <button
                      key={thread.partnerUid}
                      type="button"
                      onClick={() => {
                        setSelectedSellerPartner({
                          uid: thread.partnerUid,
                          name: thread.partnerName,
                          appId: thread.appId,
                          appTitle: thread.appTitle,
                        });
                        setMobileShowThread(true);
                      }}
                      className={`w-full p-2.5 rounded-xl text-left transition-colors ${
                        selectedSellerPartner?.uid === thread.partnerUid
                          ? 'bg-white/[0.08] border border-white/15'
                          : 'hover:bg-white/[0.04] border border-transparent'
                      }`}
                    >
                      <p className="text-xs font-semibold text-white truncate">
                        {thread.partnerName}
                      </p>
                      <p className="text-[11px] text-[#9CA3AF] truncate mt-0.5">{thread.lastText}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}

        {/* Direct Chat Stream & Composer */}
        <div
          className={`flex-1 min-h-0 flex flex-col rounded-2xl bg-[#13161F] border border-white/10 overflow-hidden ${
            showSidebar && !mobileShowThread ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Header Banner */}
          <div className="px-4 py-3.5 border-b border-white/10 bg-[#161924] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {showSidebar && (
                <button
                  type="button"
                  onClick={() => setMobileShowThread(false)}
                  aria-label="Back to conversations"
                  className="md:hidden p-1.5 rounded-lg bg-white/5 text-[#D1D5DB] hover:text-white shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              {activeChannel === 'broadcasts' ? (
                <Megaphone className="w-4 h-4 text-amber-400 shrink-0" />
              ) : activeChannel === 'sellers' && selectedSellerPartner ? (
                <Store className="w-4 h-4 text-blue-400 shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
              )}
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white truncate">{headerTitle}</h3>
                <p className="text-[11px] text-[#9CA3AF] truncate">{headerSubtitle}</p>
              </div>
            </div>

            {!isAdmin && activeChannel === 'sellers' ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedSellerPartner(null);
                  setActiveChannel('support');
                }}
                className="text-[11px] font-semibold text-[#10B981] hover:text-[#34D399] shrink-0"
              >
                Switch to Admin Support
              </button>
            ) : (
              <span className="text-[11px] font-mono-nums text-[#34D399] shrink-0" data-studios={extraDevelopersCount}>
                Direct Live
              </span>
            )}
          </div>

          {/* Messages Stream */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
            {!currentUser ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
                <Lock className="w-8 h-8 text-[#9CA3AF]" />
                <p className="text-sm text-white font-medium">Authentication Required</p>
                <p className="text-xs text-[#9CA3AF] max-w-sm">
                  Sign in to your account to send messages directly to our Admin Support team.
                </p>
                <button
                  type="button"
                  onClick={onRequestAuth}
                  className="px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#090A0F] font-bold text-xs transition-colors"
                >
                  Sign In
                </button>
              </div>
            ) : activeChannel === 'support' && isAdmin && !selectedSupportUid ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2 text-[#9CA3AF]">
                <ShieldCheck className="w-8 h-8 text-[#4E5669]" />
                <p className="text-sm text-white font-medium">Admin Support Inbox</p>
                <p className="text-xs max-w-sm">
                  User messages sent to Support appear on the left. Select a user to view history and reply directly.
                </p>
              </div>
            ) : visibleMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2 text-[#9CA3AF]">
                <MessageSquare className="w-8 h-8 text-[#4E5669]" />
                <p className="text-sm text-white font-medium">
                  {activeChannel === 'broadcasts' ? 'No broadcast alerts yet' : 'Message Admin Support'}
                </p>
                <p className="text-xs max-w-sm">
                  {activeChannel === 'broadcasts'
                    ? 'Official platform notices will appear here.'
                    : 'Type your message below and it will go directly to our Admin team.'}
                </p>
              </div>
            ) : (
              visibleMessages.map((msg) => {
                const isMe = msg.senderUid === currentUser.uid;
                const isAdminMsg = msg.senderRole === 'admin';
                const isSellerMsgRole = msg.senderRole === 'seller';

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} space-y-1`}
                  >
                    <div className="flex items-center gap-2 text-[11px] text-[#9CA3AF]">
                      <span className="font-semibold text-white/90">
                        {isMe ? 'You' : isAdminMsg ? 'Admin Support' : msg.senderName}
                      </span>
                      {(isAdminMsg || isSellerMsgRole) && !isMe && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={isAdminMsg ? 'text-amber-300 font-medium' : 'text-blue-300 font-medium'}>
                            {isAdminMsg ? 'Admin' : 'Seller'}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-nums text-[10px]">
                        {formatTimestamp(msg.createdAt)}
                      </span>
                      {isMe && !isBroadcastMsg(msg) && (
                        msg.read ? (
                          <CheckCheck className="w-3.5 h-3.5 text-[#34D399]" aria-label="Read" />
                        ) : (
                          <Check className="w-3.5 h-3.5 text-[#6B7280]" aria-label="Sent" />
                        )
                      )}
                    </div>

                    <div
                      className={`max-w-md sm:max-w-lg px-4 py-3 rounded-2xl text-xs sm:text-sm leading-relaxed ${
                        isMe
                          ? 'bg-[#059669] text-white rounded-br-sm'
                          : isAdminMsg
                          ? 'bg-amber-950/35 border border-amber-500/30 text-amber-100 rounded-bl-sm'
                          : 'bg-[#1A1E2B] border border-white/10 text-white rounded-bl-sm'
                      }`}
                    >
                      {msg.appTitle && (
                        <div className="text-[11px] font-medium text-emerald-200 mb-1.5 pb-1 border-b border-white/10">
                          App: {msg.appTitle}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Direct Composer Form */}
          {currentUser && (
            <form
              onSubmit={handleSendMessage}
              className="p-3 sm:p-4 border-t border-white/10 bg-[#161924] space-y-2 shrink-0"
            >
              {sendError && (
                <p className="text-xs text-red-400 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{sendError}</span>
                </p>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  disabled={!canSendInCurrentView || sending}
                  value={inputText}
                  onChange={(e) => {
                    setInputText(e.target.value);
                    if (sendError) setSendError('');
                  }}
                  placeholder={
                    activeChannel === 'broadcasts'
                      ? 'Post an official broadcast message to all users…'
                      : activeChannel === 'sellers' && selectedSellerPartner
                      ? `Message ${selectedSellerPartner.name}…`
                      : isAdmin && activeSupportPartner
                      ? `Reply directly to ${activeSupportPartner.partnerName}…`
                      : 'Write a message directly to Admin Support…'
                  }
                  className="flex-1 h-11 px-4 bg-[#0D0F14] border border-white/10 focus:border-[#10B981] rounded-xl text-xs sm:text-sm text-white placeholder:text-[#6B7280] outline-none disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!canSendInCurrentView || sending || !inputText.trim()}
                  className="h-11 px-4 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#090A0F] font-bold text-xs transition-colors active:scale-[0.98] disabled:opacity-45 flex items-center gap-1.5 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
