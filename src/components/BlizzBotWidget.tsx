import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Send,
  RotateCcw,
  X,
  Sparkles,
  Crown,
  CreditCard,
  Compass,
} from 'lucide-react';
import type { AppEntry } from '../types/marketplace';

interface BlizzMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  isError?: boolean;
}

interface BlizzBotWidgetProps {
  apps: AppEntry[];
  currentView: string;
  userName?: string;
  hidden?: boolean;
}

const QUICK_PROMPTS = [
  { label: 'Apps nzuri leo', icon: Sparkles },
  { label: 'VIP inasaidia nini?', icon: Crown },
  { label: 'Jinsi ya kulipia', icon: CreditCard },
  { label: 'Niongoze kwenye soko', icon: Compass },
];

function BlizzAvatar({
  size = 30,
  animated = true,
  uid = 'blizz',
}: {
  size?: number;
  animated?: boolean;
  uid?: string;
}) {
  const hatGradId = `${uid}-hat-grad`;
  const brimGradId = `${uid}-brim-grad`;
  const bodyGradId = `${uid}-body-grad`;

  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      animate={animated ? { y: [0, -1.8, 0] } : undefined}
      transition={animated ? { duration: 3, repeat: Infinity, ease: 'easeInOut' } : undefined}
      className="shrink-0 overflow-visible"
    >
      <defs>
        <linearGradient id={hatGradId} x1="12" y1="4" x2="36" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F87171" />
          <stop offset="45%" stopColor="#EF4444" />
          <stop offset="100%" stopColor="#B91C1C" />
        </linearGradient>
        <linearGradient id={brimGradId} x1="9" y1="15" x2="35" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E5E7EB" />
        </linearGradient>
        <linearGradient id={bodyGradId} x1="10" y1="16" x2="38" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E293B" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
      </defs>

      {/* Head */}
      <rect x="10" y="17" width="28" height="24" rx="11" fill={`url(#${bodyGradId})`} />
      {/* Subtle head sheen */}
      <rect x="13" y="19" width="22" height="5" rx="2.5" fill="#FFFFFF" fillOpacity="0.06" />

      {/* Ear nubs */}
      <rect x="6" y="25" width="4" height="8.5" rx="2" fill="#10B981" fillOpacity="0.92" />
      <rect x="38" y="25" width="4" height="8.5" rx="2" fill="#10B981" fillOpacity="0.92" />

      {/* Visor */}
      <rect x="13.5" y="22.5" width="21" height="12" rx="6" fill="#070B11" />

      {/* Blinking Eyes */}
      <motion.rect
        x="17.6"
        y="25.8"
        width="4.2"
        height="5.4"
        rx="2.1"
        fill="#34D399"
        animate={animated ? { scaleY: [1, 1, 0.14, 1, 1] } : undefined}
        transition={
          animated
            ? { duration: 4.4, repeat: Infinity, times: [0, 0.44, 0.48, 0.52, 1], ease: 'easeInOut' }
            : undefined
        }
        style={{ transformOrigin: '19.7px 28.5px' }}
      />
      <motion.rect
        x="26.2"
        y="25.8"
        width="4.2"
        height="5.4"
        rx="2.1"
        fill="#34D399"
        animate={animated ? { scaleY: [1, 1, 0.14, 1, 1] } : undefined}
        transition={
          animated
            ? { duration: 4.4, repeat: Infinity, times: [0, 0.44, 0.48, 0.52, 1], ease: 'easeInOut' }
            : undefined
        }
        style={{ transformOrigin: '28.3px 28.5px' }}
      />

      {/* Rosy subtle holiday cheeks */}
      <circle cx="15.8" cy="31.5" r="1.4" fill="#F87171" fillOpacity="0.45" />
      <circle cx="32.2" cy="31.5" r="1.4" fill="#F87171" fillOpacity="0.45" />

      {/* Friendly smile */}
      <path
        d="M20.2 37.2C21.6 38.6 26.4 38.6 27.8 37.2"
        stroke="#34D399"
        strokeOpacity="0.88"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Christmas Santa Hat */}
      <g>
        {/* Hat body swooping gracefully to the right */}
        <path
          d="M11.5 18.5C12.2 10.2 18.8 4.8 27 5.2C32.5 5.5 36.2 9.4 39.2 13.8C36.6 13.2 33.8 14 32 16.2C31.8 13.8 30.8 12.1 28.8 11.4C26.2 10.5 23 11.6 20.5 13.6L32.8 18.5H11.5Z"
          fill={`url(#${hatGradId})`}
        />
        {/* Hat fold highlight */}
        <path
          d="M15.6 14.8C17.2 9.8 21.8 7 27.4 7.3"
          stroke="#FCA5A5"
          strokeOpacity="0.55"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        {/* Fluffy white fur brim */}
        <rect x="9.5" y="15.6" width="25.5" height="5.4" rx="2.7" fill={`url(#${brimGradId})`} />
        <circle cx="13.5" cy="18.2" r="2.7" fill="#FFFFFF" />
        <circle cx="19" cy="18.6" r="2.8" fill="#FFFFFF" />
        <circle cx="25" cy="18.4" r="2.8" fill="#FFFFFF" />
        <circle cx="31.2" cy="18.1" r="2.7" fill="#FFFFFF" />

        {/* Gently swaying white pom-pom */}
        <motion.g
          animate={animated ? { rotate: [-7, 9, -7], y: [0, 1.2, 0] } : undefined}
          transition={animated ? { duration: 2.6, repeat: Infinity, ease: 'easeInOut' } : undefined}
          style={{ transformOrigin: '36px 12px' }}
        >
          <circle cx="39.8" cy="14.2" r="3.4" fill="#FFFFFF" />
          <circle cx="38.8" cy="13.2" r="1.2" fill="#F3F4F6" fillOpacity="0.7" />
        </motion.g>
      </g>
    </motion.svg>
  );
}

export function BlizzBotWidget({
  apps,
  currentView,
  userName,
  hidden = false,
}: BlizzBotWidgetProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<BlizzMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [hasOpenedOnce, setHasOpenedOnce] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const catalogSummary = useMemo(() => {
    if (!apps.length) return '';
    return apps
      .slice(0, 14)
      .map((a) => {
        const priceLabel = a.priceUsd && a.priceUsd > 0 ? `$${a.priceUsd.toFixed(2)}` : 'Free';
        return `- ${a.title} (${a.category}, ${priceLabel})`;
      })
      .join('\n');
  }, [apps]);

  useEffect(() => {
    if (open) {
      setHasOpenedOnce(true);
      const t = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 220);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending, open]);

  if (hidden) return null;

  const sendMessage = async (textOverride?: string) => {
    const clean = (textOverride ?? draft).trim();
    if (!clean || sending) return;

    const userMsg: BlizzMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
    };

    const historyPayload = messages
      .filter((m) => !m.isError)
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setDraft('');
    setSending(true);

    try {
      const res = await fetch('/api/blizz/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: historyPayload,
          currentView,
          userName,
          catalogSummary,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Imeshindwa kupata jibu kutoka kwa Blizz.');
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: 'model',
          text: data.reply!,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'model',
          text: err instanceof Error ? err.message : 'Kuna hitilafu kidogo. Tafadhali jaribu tena.',
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleReset = () => {
    setMessages([]);
    setDraft('');
    inputRef.current?.focus();
  };

  const hasMessages = messages.length > 0;

  return (
    <>
      {/* Soft atmospheric backdrop when open */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="blizz-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[6px]"
            style={{ WebkitBackdropFilter: 'blur(6px)' }}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Tall, Spacious, Borderless Frosted-Blur Chat Panel */}
      <AnimatePresence>
        {open && (
          <motion.section
            key="blizz-panel"
            role="dialog"
            aria-label="Chat na Blizz"
            initial={{ opacity: 0, y: 24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 350, damping: 28, mass: 0.8 }}
            className="fixed bottom-[144px] left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-[max(1rem,calc(50%-10.4rem))] z-50 w-[min(calc(100vw-1.5rem),400px)] h-[min(72dvh,590px)] rounded-[32px] bg-gradient-to-b from-[#0E141D]/68 via-[#0A0E16]/62 to-[#090D14]/72 backdrop-blur-3xl shadow-[0_32px_90px_rgba(0,0,0,0.72)] border-0 flex flex-col overflow-hidden"
            style={{ WebkitBackdropFilter: 'blur(36px) saturate(165%)' }}
          >
            {/* Ambient borderless glow washes inside the frosted panel */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 -right-14 w-56 h-56 rounded-full bg-[#EF4444]/14 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-[#10B981]/16 blur-3xl"
            />

            {/* Header (borderless) */}
            <div className="relative px-5 pt-4 pb-3 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-white/[0.08] flex items-center justify-center shrink-0">
                  <BlizzAvatar size={36} animated uid="blizz-header" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-[15px] font-semibold text-white tracking-tight truncate leading-tight">
                    Blizz
                  </h2>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#34D399] animate-pulse" />
                    <span className="text-[11px] text-white/55">Msaidizi wa Vortex · Online</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {hasMessages && (
                  <button
                    type="button"
                    onClick={handleReset}
                    aria-label="Anza upya mazungumzo"
                    title="Anza upya"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.1] transition-colors border-0"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Funga Blizz"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-white/65 hover:text-white hover:bg-white/[0.1] transition-colors border-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body: Curated Welcome Hero OR Full-Height Chat Feed */}
            <div
              ref={scrollRef}
              className="relative flex-1 overflow-y-auto px-5 py-3 flex flex-col scroll-smooth"
            >
              {!hasMessages ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-4 gap-5">
                  <div className="relative">
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-[#10B981]/20 blur-2xl scale-125 pointer-events-none"
                    />
                    <BlizzAvatar size={92} animated uid="blizz-hero" />
                  </div>

                  <div className="space-y-1.5 max-w-[260px]">
                    <h3 className="text-xl font-semibold text-white tracking-tight">
                      Mambo{userName ? `, ${userName.split(' ')[0]}` : ''}!
                    </h3>
                    <p className="text-[13px] leading-relaxed text-white/65">
                      Mimi ni <span className="text-white font-medium">Blizz</span>. Niulize chochote kuhusu apps, VIP, malipo, au jinsi ya kutumia soko.
                    </p>
                  </div>

                  <div className="w-full grid grid-cols-2 gap-2.5 pt-1">
                    {QUICK_PROMPTS.map(({ label, icon: Icon }) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => void sendMessage(label)}
                        className="p-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.13] text-left transition-all active:scale-[0.98] border-0 flex flex-col gap-2"
                      >
                        <Icon className="w-4 h-4 text-[#34D399]" />
                        <span className="text-[12px] font-medium text-white/90 leading-snug">
                          {label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5 pb-2 mt-auto">
                  {messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    return (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22 }}
                        className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}
                      >
                        {!isUser && (
                          <div className="w-7 h-7 rounded-xl bg-white/[0.08] flex items-center justify-center shrink-0 mb-0.5">
                            <BlizzAvatar size={22} animated={false} uid={`msg-${msg.id}`} />
                          </div>
                        )}
                        <div
                          className={`max-w-[82%] rounded-[20px] px-4 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words border-0 ${
                            isUser
                              ? 'bg-[#10B981]/30 text-white rounded-br-md shadow-[0_8px_24px_rgba(16,185,129,0.16)]'
                              : msg.isError
                                ? 'bg-rose-500/22 text-rose-100 rounded-bl-md'
                                : 'bg-white/[0.1] text-[#F3F4F6] rounded-bl-md'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </motion.div>
                    );
                  })}

                  {sending && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex items-end gap-2 justify-start"
                    >
                      <div className="w-7 h-7 rounded-xl bg-white/[0.08] flex items-center justify-center shrink-0 mb-0.5">
                        <BlizzAvatar size={22} animated uid="blizz-typing" />
                      </div>
                      <div className="px-4 py-3 rounded-[20px] rounded-bl-md bg-white/[0.1] flex items-center gap-1.5">
                        {[0, 1, 2].map((idx) => (
                          <motion.span
                            key={idx}
                            className="w-1.5 h-1.5 rounded-full bg-[#34D399]"
                            animate={{ y: [0, -4, 0], opacity: [0.45, 1, 0.45] }}
                            transition={{
                              duration: 0.9,
                              repeat: Infinity,
                              delay: idx * 0.16,
                              ease: 'easeInOut',
                            }}
                          />
                        ))}
                      </div>
                    </motion.div>
                  )}
                </div>
              )}
            </div>

            {/* Borderless Composer Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
              className="relative px-4 pb-4 pt-2 shrink-0 flex items-center gap-2.5"
            >
              <input
                ref={inputRef}
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Muulize Blizz..."
                maxLength={1000}
                disabled={sending}
                className="flex-1 min-w-0 h-11 px-4 rounded-full bg-white/[0.1] focus:bg-white/[0.16] text-[13.5px] text-white placeholder:text-white/45 outline-none border-0 ring-0 transition-colors disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                aria-label="Tuma ujumbe kwa Blizz"
                className="w-11 h-11 rounded-full bg-[#10B981] hover:bg-[#34D399] text-[#0D0F13] flex items-center justify-center shrink-0 transition-all active:scale-95 disabled:opacity-35 border-0 shadow-[0_8px_24px_rgba(16,185,129,0.38)]"
              >
                <Send className="w-[17px] h-[17px] -translate-x-[1px] translate-y-[0.5px]" />
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Animated Mini Floating Bot Button with Christmas Hat (above bottom navigation bar) */}
      <motion.button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? 'Funga Blizz' : 'Chat na Blizz'}
        aria-expanded={open}
        title="Blizz"
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{
          scale: 1,
          opacity: 1,
          y: open ? 0 : [0, -4, 0],
        }}
        transition={{
          scale: { type: 'spring', stiffness: 420, damping: 24 },
          opacity: { duration: 0.25 },
          y: open ? { duration: 0.2 } : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' },
        }}
        whileHover={{ scale: 1.09 }}
        whileTap={{ scale: 0.92 }}
        className="fixed bottom-[84px] right-5 sm:right-[max(1rem,calc(50%-10.4rem))] z-50 w-12 h-12 rounded-full bg-[#111822]/82 backdrop-blur-xl shadow-[0_12px_30px_rgba(0,0,0,0.6),0_0_22px_rgba(239,68,68,0.22),0_0_16px_rgba(16,185,129,0.22)] border-0 flex items-center justify-center"
        style={{ WebkitBackdropFilter: 'blur(22px)' }}
      >
        {!open && !hasOpenedOnce && (
          <motion.span
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-[#10B981]/28 pointer-events-none"
            animate={{ scale: [1, 1.5], opacity: [0.55, 0] }}
            transition={{ duration: 2.3, repeat: Infinity, ease: 'easeOut' }}
          />
        )}

        <AnimatePresence mode="wait" initial={false}>
          {open ? (
            <motion.span
              key="blizz-close"
              initial={{ rotate: -90, opacity: 0, scale: 0.7 }}
              animate={{ rotate: 0, opacity: 1, scale: 1 }}
              exit={{ rotate: 90, opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.16 }}
              className="flex items-center justify-center text-white"
            >
              <X className="w-[18px] h-[18px]" />
            </motion.span>
          ) : (
            <motion.span
              key="blizz-icon"
              initial={{ rotate: 10, opacity: 0, scale: 0.85 }}
              animate={{ rotate: 0, opacity: 1, scale: 1 }}
              exit={{ rotate: -10, opacity: 0, scale: 0.85 }}
              transition={{ duration: 0.16 }}
              className="relative flex items-center justify-center -translate-y-[1px]"
            >
              <BlizzAvatar size={36} animated uid="blizz-fab" />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </>
  );
}
