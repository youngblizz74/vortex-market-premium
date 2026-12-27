import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronLeft,
  Copy,
  Loader2,
  Lock,
  Megaphone,
  MessageSquare,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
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

const SUPPORT_STARTERS = [
  'Malipo yangu hayajasoma',
  'Msaada wa kupakua APK',
  'Swali kuhusu VIP plan',
  'Nataka kuwa muuzaji',
];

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

function getInitials(name: string): string {
  const parts = (name || 'U').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatTimeShort(raw: unknown): string {
  const ms = getMsgMs(raw);
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatThreadTime(ms: number): string {
  if (!ms) return '';
  const diffMin = Math.floor((Date.now() - ms) / 60_000);
  if (diffMin < 1) return 'Now';
  if (diffMin < 60) return `${diffMin}m`;
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Jana';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function getDateBucketLabel(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Leo';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Jana';
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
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
  const [searchQuery, setSearchQuery] = useState('');
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const streamRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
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

  // Escape key closes chat
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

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

  // Seller threads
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

  const filteredSupportThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return supportThreads;
    return supportThreads.filter(
      (t) =>
        t.partnerName.toLowerCase().includes(q) || t.lastText.toLowerCase().includes(q)
    );
  }, [searchQuery, supportThreads]);

  const filteredSellerThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sellerThreads;
    return sellerThreads.filter(
      (t) =>
        t.partnerName.toLowerCase().includes(q) ||
        t.lastText.toLowerCase().includes(q) ||
        (t.appTitle || '').toLowerCase().includes(q)
    );
  }, [searchQuery, sellerThreads]);

  const broadcastMessages = useMemo(() => messages.filter(isBroadcastMsg), [messages]);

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
      return broadcastMessages;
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
  }, [
    activeChannel,
    broadcastMessages,
    currentUser,
    isAdmin,
    messages,
    selectedSellerPartner,
    selectedSupportUid,
  ]);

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

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [inputText]);

  const handleStreamScroll = () => {
    const el = streamRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 180);
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const activeSupportPartner = supportThreads.find((t) => t.partnerUid === selectedSupportUid);

  const canSendInCurrentView =
    Boolean(currentUser) &&
    (activeChannel === 'broadcasts'
      ? isAdmin
      : activeChannel === 'sellers'
        ? Boolean(selectedSellerPartner?.uid)
        : !isAdmin || Boolean(selectedSupportUid));

  const submitMessage = async (overrideText?: string) => {
    const trimmed = (overrideText ?? inputText).trim();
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
        setSendError('Wasimamizi pekee ndio wanaoweza kutuma matangazo ya jumla.');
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
        setSendError('Chagua mazungumzo ya mtumiaji upande wa kushoto kwanza.');
        return;
      }
      recipientUid = selectedSupportUid;
      recipientName = activeSupportPartner?.partnerName || 'User';
      conversationId = `support_${selectedSupportUid}`;
    } else {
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

      if (!overrideText) setInputText('');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Ujumbe umeshindwa kutumwa.');
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitMessage();
  };

  const showSidebar = isAdmin || (hasExplicitDeveloperTarget && sellerThreads.length > 0);
  const showUserChannelSwitch = !isAdmin && broadcastMessages.length > 0 && !hasExplicitDeveloperTarget;

  const headerTitle =
    activeChannel === 'broadcasts'
      ? 'Matangazo Rasmi'
      : activeChannel === 'sellers' && selectedSellerPartner
        ? selectedSellerPartner.name
        : isAdmin
          ? activeSupportPartner
            ? activeSupportPartner.partnerName
            : 'Support Inbox'
          : 'Vortex Support';

  const headerSubtitle =
    activeChannel === 'broadcasts'
      ? 'Taarifa rasmi kutoka kwa timu ya Vortex'
      : activeChannel === 'sellers' && selectedSellerPartner
        ? selectedSellerPartner.appTitle
          ? `Kuhusu: ${selectedSellerPartner.appTitle}`
          : 'Mazungumzo ya moja kwa moja na muuzaji'
        : isAdmin
          ? activeSupportPartner
            ? 'Unajibu moja kwa moja kwa mtumiaji huyu'
            : 'Chagua mtumiaji kushoto ili ujibu'
          : 'Timu ya msaada · Majibu ya moja kwa moja';

  const extraDevelopersCount = developers.length;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 overflow-hidden bg-[#07090D] text-[#F3F4F6] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Vortex Messages"
    >
      {/* Ambient background glow washes */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 -left-24 w-[420px] h-[420px] rounded-full bg-[#10B981]/12 blur-[120px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-40 -right-24 w-[440px] h-[440px] rounded-full bg-[#0EA5E9]/10 blur-[130px]"
      />

      {/* Top Glass Header Bar (borderless) */}
      <header className="relative z-10 shrink-0 px-3 sm:px-6 pt-3 pb-2.5 flex items-center justify-between gap-3 bg-[#0A0D13]/60 backdrop-blur-2xl border-0">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 pl-2.5 pr-3.5 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white/85 hover:text-white transition-all active:scale-95 border-0"
        >
          <ChevronLeft className="w-4 h-4 text-white/70" />
          <span>Rudi</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#34D399] animate-pulse shrink-0" />
          <span className="text-xs sm:text-sm font-semibold text-white/95 truncate">
            {activeChannel === 'sellers' && selectedSellerPartner
              ? 'Publisher Chat'
              : activeChannel === 'broadcasts'
                ? 'Announcements'
                : 'Vortex Messages'}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Funga chat"
          className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.13] flex items-center justify-center text-white/75 hover:text-white transition-all active:scale-95 border-0 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </header>

      {/* Optional compact channel switcher for regular users when broadcasts exist */}
      {showUserChannelSwitch && (
        <div className="relative z-10 shrink-0 px-4 pt-2 flex justify-center">
          <div className="inline-flex p-1 rounded-full bg-white/[0.06] backdrop-blur-xl gap-1 border-0">
            <button
              type="button"
              onClick={() => setActiveChannel('support')}
              className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all border-0 flex items-center gap-1.5 ${
                activeChannel === 'support'
                  ? 'bg-[#10B981]/24 text-[#34D399]'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Support</span>
              {unreadCounts.support > 0 && (
                <span className="w-4 h-4 rounded-full bg-[#10B981] text-[#07090D] text-[10px] font-bold flex items-center justify-center">
                  {unreadCounts.support}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveChannel('broadcasts')}
              className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all border-0 flex items-center gap-1.5 ${
                activeChannel === 'broadcasts'
                  ? 'bg-amber-400/22 text-amber-300'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>Matangazo</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div
        className={`relative z-10 flex-1 min-h-0 w-full mx-auto flex flex-col md:flex-row overflow-hidden px-3 sm:px-6 py-3 sm:py-4 gap-3.5 ${
          showSidebar ? 'max-w-6xl' : 'max-w-3xl'
        }`}
      >
        {/* Sidebar (Admin Inbox / Seller Threads) */}
        {showSidebar && (
          <aside
            className={`w-full md:w-[310px] shrink-0 flex flex-col gap-3 rounded-[28px] bg-white/[0.045] backdrop-blur-2xl p-3.5 border-0 shadow-[0_20px_60px_rgba(0,0,0,0.45)] overflow-hidden ${
              mobileShowThread ? 'hidden md:flex' : 'flex flex-1 md:flex-initial'
            }`}
            style={{ WebkitBackdropFilter: 'blur(26px)' }}
          >
            {isAdmin && (
              <div className="space-y-1.5 shrink-0">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black/25">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveChannel('support');
                      setSendError('');
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium transition-all border-0 ${
                      activeChannel === 'support'
                        ? 'bg-[#10B981]/22 text-[#34D399] shadow-sm'
                        : 'text-white/55 hover:text-white'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Support</span>
                    {unreadCounts.support > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#10B981] text-[#07090D] text-[10px] font-bold leading-none">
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
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium transition-all border-0 ${
                      activeChannel === 'broadcasts'
                        ? 'bg-amber-400/20 text-amber-300 shadow-sm'
                        : 'text-white/55 hover:text-white'
                    }`}
                  >
                    <Megaphone className="w-3.5 h-3.5 shrink-0" />
                    <span>Broadcast</span>
                  </button>
                </div>

                {sellerThreads.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveChannel('sellers');
                      setSendError('');
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-all border-0 ${
                      activeChannel === 'sellers'
                        ? 'bg-blue-400/20 text-blue-300'
                        : 'text-white/55 hover:text-white hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Store className="w-3.5 h-3.5" />
                      Publisher Chats
                    </span>
                    <span className="text-[11px] font-mono-nums opacity-75">
                      {sellerThreads.length}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Live Search */}
            {activeChannel !== 'broadcasts' && (
              <div className="relative shrink-0">
                <Search className="w-3.5 h-3.5 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tafuta mazungumzo..."
                  className="w-full h-9 pl-9 pr-3 rounded-full bg-white/[0.07] focus:bg-white/[0.11] text-xs text-white placeholder:text-white/40 outline-none border-0 transition-colors"
                />
              </div>
            )}

            {/* Support Threads */}
            {currentUser && activeChannel === 'support' && isAdmin && (
              <div className="flex-1 min-h-0 flex flex-col">
                <p className="text-[10px] font-semibold text-white/40 uppercase tracking-widest px-2 pb-2">
                  Watumiaji ({filteredSupportThreads.length})
                </p>
                <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
                  {filteredSupportThreads.length === 0 ? (
                    <div className="px-3 py-8 text-center text-xs text-white/45 space-y-1.5">
                      <MessageSquare className="w-6 h-6 mx-auto opacity-35" />
                      <p>Hakuna ujumbe bado.</p>
                    </div>
                  ) : (
                    filteredSupportThreads.map((thread) => {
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
                          className={`w-full p-2.5 rounded-2xl text-left transition-all border-0 flex items-center gap-3 ${
                            active
                              ? 'bg-[#10B981]/18 shadow-[inset_0_0_0_1px_rgba(52,211,153,0.18)]'
                              : 'hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="relative w-10 h-10 rounded-2xl bg-gradient-to-br from-[#10B981]/30 to-[#0EA5E9]/20 flex items-center justify-center text-xs font-bold text-white shrink-0">
                            {getInitials(thread.partnerName)}
                            {thread.unreadCount > 0 && (
                              <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#34D399] shadow-[0_0_10px_#34D399]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13px] font-semibold text-white truncate">
                                {thread.partnerName}
                              </span>
                              <span className="text-[10px] font-mono-nums text-white/40 shrink-0">
                                {formatThreadTime(thread.lastTimeMs)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-0.5">
                              <p className="text-[11.5px] text-white/55 truncate">
                                {thread.lastText}
                              </p>
                              {thread.unreadCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-[#10B981] text-[#07090D] text-[10px] font-bold leading-none shrink-0">
                                  {thread.unreadCount}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* Seller Threads */}
            {activeChannel === 'sellers' && (
              <div className="flex-1 min-h-0 flex flex-col">
                <p className="text-[10px] font-semibold text-white/40 uppercase tracking-widest px-2 pb-2">
                  Publishers ({filteredSellerThreads.length})
                </p>
                <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
                  {filteredSellerThreads.map((thread) => {
                    const active = selectedSellerPartner?.uid === thread.partnerUid;
                    return (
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
                        className={`w-full p-2.5 rounded-2xl text-left transition-all border-0 flex items-center gap-3 ${
                          active ? 'bg-blue-400/18' : 'hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-2xl bg-blue-400/20 flex items-center justify-center text-xs font-bold text-blue-200 shrink-0">
                          {getInitials(thread.partnerName)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold text-white truncate">
                              {thread.partnerName}
                            </span>
                            <span className="text-[10px] font-mono-nums text-white/40 shrink-0">
                              {formatThreadTime(thread.lastTimeMs)}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-white/55 truncate mt-0.5">
                            {thread.lastText}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeChannel === 'broadcasts' && isAdmin && (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-3 py-6 gap-2 text-white/55">
                <div className="w-12 h-12 rounded-2xl bg-amber-400/15 flex items-center justify-center text-amber-300">
                  <Megaphone className="w-5 h-5" />
                </div>
                <p className="text-xs font-semibold text-white">Broadcast Mode</p>
                <p className="text-[11px] leading-relaxed">
                  Kila ujumbe utakaotuma hapa utaonekana kwa watumiaji wote wa Vortex Market.
                </p>
              </div>
            )}
          </aside>
        )}

        {/* Active Chat Surface (Borderless Frosted Glass) */}
        <section
          className={`relative flex-1 min-h-0 flex flex-col rounded-[30px] bg-gradient-to-b from-[#0F141E]/78 via-[#0B0F17]/74 to-[#090D14]/82 backdrop-blur-3xl border-0 shadow-[0_28px_80px_rgba(0,0,0,0.6)] overflow-hidden ${
            showSidebar && !mobileShowThread ? 'hidden md:flex' : 'flex'
          }`}
          style={{ WebkitBackdropFilter: 'blur(30px) saturate(150%)' }}
        >
          {/* Thread Header (borderless) */}
          <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-b from-white/[0.06] to-transparent flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {showSidebar && (
                <button
                  type="button"
                  onClick={() => setMobileShowThread(false)}
                  aria-label="Rudi kwenye mazungumzo"
                  className="md:hidden w-9 h-9 rounded-full bg-white/[0.08] flex items-center justify-center text-white/80 hover:text-white shrink-0 border-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}

              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  activeChannel === 'broadcasts'
                    ? 'bg-amber-400/20 text-amber-300'
                    : activeChannel === 'sellers' && selectedSellerPartner
                      ? 'bg-blue-400/20 text-blue-300'
                      : 'bg-[#10B981]/20 text-[#34D399]'
                }`}
              >
                {activeChannel === 'broadcasts' ? (
                  <Megaphone className="w-4.5 h-4.5" />
                ) : activeChannel === 'sellers' && selectedSellerPartner ? (
                  <Store className="w-4.5 h-4.5" />
                ) : (
                  <ShieldCheck className="w-4.5 h-4.5" />
                )}
              </div>

              <div className="min-w-0">
                <h2 className="text-[14px] sm:text-[15px] font-semibold text-white truncate leading-tight">
                  {headerTitle}
                </h2>
                <p className="text-[11px] text-white/55 truncate mt-0.5">{headerSubtitle}</p>
              </div>
            </div>

            {!isAdmin && activeChannel === 'sellers' ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedSellerPartner(null);
                  setActiveChannel('support');
                }}
                className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-medium text-[#34D399] shrink-0 transition-colors border-0"
              >
                Admin Support
              </button>
            ) : (
              <span
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] text-[11px] text-white/70 shrink-0"
                data-studios={extraDevelopersCount}
              >
                <Lock className="w-3 h-3 text-[#34D399]" />
                Direct Live
              </span>
            )}
          </div>

          {/* Messages Stream */}
          <div
            ref={streamRef}
            onScroll={handleStreamScroll}
            className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-3 flex flex-col scroll-smooth"
          >
            {!currentUser ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-4">
                <div className="w-16 h-16 rounded-3xl bg-white/[0.06] flex items-center justify-center">
                  <Lock className="w-7 h-7 text-[#34D399]" />
                </div>
                <div className="space-y-1.5 max-w-xs">
                  <p className="text-base font-semibold text-white">Ingia kwanza kuchat</p>
                  <p className="text-xs text-white/60 leading-relaxed">
                    Ingia kwenye akaunti yako ili uwasiliane moja kwa moja na timu ya msaada ya Vortex.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onRequestAuth}
                  className="px-6 py-2.5 rounded-full bg-[#10B981] hover:bg-[#34D399] text-[#07090D] font-semibold text-xs transition-all active:scale-95 shadow-[0_10px_28px_rgba(16,185,129,0.3)] border-0"
                >
                  Sign In
                </button>
              </div>
            ) : activeChannel === 'support' && isAdmin && !selectedSupportUid ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-3 text-white/55">
                <div className="w-14 h-14 rounded-3xl bg-white/[0.06] flex items-center justify-center">
                  <ShieldCheck className="w-6 h-6 text-[#34D399]/80" />
                </div>
                <p className="text-sm text-white font-semibold">Support Inbox</p>
                <p className="text-xs max-w-xs leading-relaxed">
                  Chagua ujumbe wa mtumiaji upande wa kushoto ili uone historia na umjibu moja kwa moja.
                </p>
              </div>
            ) : visibleMessages.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-4 gap-5">
                <div className="relative">
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[#10B981]/20 blur-2xl scale-150 pointer-events-none"
                  />
                  <div className="relative w-16 h-16 rounded-3xl bg-white/[0.08] flex items-center justify-center">
                    {activeChannel === 'broadcasts' ? (
                      <Megaphone className="w-7 h-7 text-amber-300" />
                    ) : (
                      <Sparkles className="w-7 h-7 text-[#34D399]" />
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 max-w-sm">
                  <p className="text-base font-semibold text-white">
                    {activeChannel === 'broadcasts'
                      ? 'Hakuna matangazo kwa sasa'
                      : activeChannel === 'sellers' && selectedSellerPartner
                        ? `Anza mazungumzo na ${selectedSellerPartner.name}`
                        : 'Tunawezaje kukusaidia leo?'}
                  </p>
                  <p className="text-xs text-white/60 leading-relaxed">
                    {activeChannel === 'broadcasts'
                      ? 'Taarifa rasmi za Vortex zitaonekana hapa.'
                      : 'Andika ujumbe wako hapa chini na utafika moja kwa moja kwenye inbox yetu.'}
                  </p>
                </div>

                {!isAdmin && activeChannel === 'support' && (
                  <div className="w-full max-w-md flex flex-wrap justify-center gap-2 pt-1">
                    {SUPPORT_STARTERS.map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        onClick={() => void submitMessage(starter)}
                        className="px-3.5 py-2 rounded-full bg-white/[0.07] hover:bg-[#10B981]/22 text-xs text-white/85 hover:text-white transition-all active:scale-95 border-0"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1.5 pb-2 mt-auto">
                {visibleMessages.map((msg, idx) => {
                  const isMe = msg.senderUid === currentUser.uid;
                  const isAdminMsg = msg.senderRole === 'admin';
                  const isSellerMsgRole = msg.senderRole === 'seller';
                  const msgMs = getMsgMs(msg.createdAt);
                  const prev = idx > 0 ? visibleMessages[idx - 1] : null;
                  const next = idx < visibleMessages.length - 1 ? visibleMessages[idx + 1] : null;
                  const dateLabel = getDateBucketLabel(msgMs);
                  const prevDateLabel = prev ? getDateBucketLabel(getMsgMs(prev.createdAt)) : null;
                  const showDateDivider = dateLabel !== prevDateLabel;

                  const sameAsPrev =
                    Boolean(prev) && !showDateDivider && prev!.senderUid === msg.senderUid;
                  const sameAsNext =
                    Boolean(next) &&
                    getDateBucketLabel(getMsgMs(next!.createdAt)) === dateLabel &&
                    next!.senderUid === msg.senderUid;

                  const bubbleCorners = isMe
                    ? `${sameAsPrev ? 'rounded-tr-md' : 'rounded-tr-[22px]'} ${
                        sameAsNext ? 'rounded-br-md' : 'rounded-br-[6px]'
                      } rounded-l-[22px]`
                    : `${sameAsPrev ? 'rounded-tl-md' : 'rounded-tl-[22px]'} ${
                        sameAsNext ? 'rounded-bl-md' : 'rounded-bl-[6px]'
                      } rounded-r-[22px]`;

                  return (
                    <React.Fragment key={msg.id}>
                      {showDateDivider && (
                        <div className="py-3 flex justify-center">
                          <span className="px-3 py-1 rounded-full bg-white/[0.06] text-[10px] font-medium text-white/55 tracking-wide">
                            {dateLabel}
                          </span>
                        </div>
                      )}

                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.18 }}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} ${
                          sameAsPrev ? 'mt-0.5' : 'mt-3'
                        }`}
                      >
                        {!isMe && !sameAsPrev && (
                          <span className="px-11 pb-1 text-[10.5px] font-medium text-white/50 flex items-center gap-1.5">
                            <span>{isAdminMsg ? 'Admin Support' : msg.senderName}</span>
                            {isAdminMsg && (
                              <span className="text-amber-300 text-[10px] font-semibold">
                                ADMIN
                              </span>
                            )}
                            {!isAdminMsg && isSellerMsgRole && (
                              <span className="text-blue-300 text-[10px] font-semibold">
                                SELLER
                              </span>
                            )}
                          </span>
                        )}

                        <div
                          className={`group flex items-end gap-2 max-w-[88%] sm:max-w-[74%] ${
                            isMe ? 'flex-row-reverse' : 'flex-row'
                          }`}
                        >
                          {!isMe && (
                            <div className="w-7 h-7 shrink-0">
                              {!sameAsNext && (
                                <div
                                  className={`w-7 h-7 rounded-xl flex items-center justify-center text-[10px] font-bold ${
                                    isAdminMsg
                                      ? 'bg-amber-400/20 text-amber-300'
                                      : isBroadcastMsg(msg)
                                        ? 'bg-amber-400/20 text-amber-300'
                                        : 'bg-white/[0.1] text-white/90'
                                  }`}
                                >
                                  {isAdminMsg ? (
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                  ) : isBroadcastMsg(msg) ? (
                                    <Megaphone className="w-3.5 h-3.5" />
                                  ) : (
                                    getInitials(msg.senderName)
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          <div
                            className={`relative px-4 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words border-0 ${bubbleCorners} ${
                              isMe
                                ? 'bg-gradient-to-br from-[#10B981]/90 to-[#059669]/92 text-white shadow-[0_8px_24px_rgba(16,185,129,0.2)]'
                                : isAdminMsg
                                  ? 'bg-amber-400/[0.14] text-amber-50'
                                  : isBroadcastMsg(msg)
                                    ? 'bg-amber-400/[0.12] text-amber-50'
                                    : 'bg-white/[0.09] text-[#F3F4F6]'
                            }`}
                          >
                            {msg.appTitle && (
                              <div className="text-[10.5px] font-semibold text-white/80 mb-1 opacity-90">
                                {msg.appTitle}
                              </div>
                            )}
                            <p>{msg.text}</p>
                            <div
                              className={`mt-1 flex items-center justify-end gap-1 text-[10px] font-mono-nums ${
                                isMe ? 'text-white/75' : 'text-white/40'
                              }`}
                            >
                              <span>{formatTimeShort(msg.createdAt)}</span>
                              {isMe && !isBroadcastMsg(msg) && (
                                msg.read ? (
                                  <CheckCheck className="w-3 h-3 text-white" aria-label="Read" />
                                ) : (
                                  <Check className="w-3 h-3 text-white/65" aria-label="Sent" />
                                )
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => void handleCopy(msg.id, msg.text)}
                            aria-label="Nakili ujumbe"
                            title="Copy"
                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-7 h-7 rounded-full bg-white/[0.07] hover:bg-white/[0.14] flex items-center justify-center text-white/55 hover:text-white transition-all shrink-0 border-0"
                          >
                            {copiedId === msg.id ? (
                              <Check className="w-3.5 h-3.5 text-[#34D399]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </motion.div>
                    </React.Fragment>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Scroll to bottom floating pill */}
          <AnimatePresence>
            {showScrollBottom && (
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.8, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.8, y: 8 }}
                onClick={scrollToBottom}
                aria-label="Shuka chini"
                className="absolute bottom-20 right-5 z-20 w-9 h-9 rounded-full bg-[#101824]/90 backdrop-blur-xl shadow-[0_10px_28px_rgba(0,0,0,0.55)] flex items-center justify-center text-white/85 hover:text-white border-0"
              >
                <ArrowDown className="w-4 h-4" />
              </motion.button>
            )}
          </AnimatePresence>

          {/* Borderless Frosted Composer Bar */}
          {currentUser && (
            <form
              onSubmit={handleFormSubmit}
              className="px-3.5 sm:px-5 pb-3.5 sm:pb-4 pt-2 bg-gradient-to-t from-white/[0.04] to-transparent space-y-2 shrink-0"
            >
              {sendError && (
                <div className="px-3.5 py-2 rounded-2xl bg-rose-500/18 text-xs text-rose-200 flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{sendError}</span>
                </div>
              )}

              <div className="flex items-end gap-2">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  disabled={!canSendInCurrentView || sending}
                  value={inputText}
                  onChange={(e) => {
                    setInputText(e.target.value);
                    if (sendError) setSendError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void submitMessage();
                    }
                  }}
                  placeholder={
                    activeChannel === 'broadcasts'
                      ? isAdmin
                        ? 'Andika tangazo kwa watumiaji wote...'
                        : 'Matangazo rasmi ya Vortex (read-only)'
                      : activeChannel === 'sellers' && selectedSellerPartner
                        ? `Mwandikie ${selectedSellerPartner.name}...`
                        : isAdmin && activeSupportPartner
                          ? `Mjibu ${activeSupportPartner.partnerName}...`
                          : 'Andika ujumbe kwa Vortex Support...'
                  }
                  className="flex-1 min-w-0 min-h-[44px] max-h-[120px] py-3 px-4 rounded-[24px] bg-white/[0.09] focus:bg-white/[0.14] text-[13.5px] text-white placeholder:text-white/45 outline-none border-0 resize-none transition-colors disabled:opacity-45 leading-snug"
                />
                <button
                  type="submit"
                  disabled={!canSendInCurrentView || sending || !inputText.trim()}
                  aria-label="Tuma ujumbe"
                  className="w-11 h-11 rounded-full bg-[#10B981] hover:bg-[#34D399] text-[#07090D] flex items-center justify-center shrink-0 transition-all active:scale-95 disabled:opacity-35 border-0 shadow-[0_8px_24px_rgba(16,185,129,0.34)]"
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-[17px] h-[17px] -translate-x-[1px] translate-y-[0.5px]" />
                  )}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </motion.div>
  );
}
