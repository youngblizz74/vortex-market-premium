import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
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
import { usePreferences } from '../contexts/PreferencesContext';
import { formatAppDisplayPrice, getAppPricing } from '../lib/rewards';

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

const PANEL_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

function BlizzAvatar({
  size = 30,
  animated = true,
  uid = 'blizz',
}: {
  size?: number;
  animated?: boolean;
  uid?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  const shouldAnimate = animated && !prefersReducedMotion;
  const paperGradId = `${uid}-paper-grad`;
  const hatRedGradId = `${uid}-hat-red-grad`;
  const brimPaperId = `${uid}-brim-paper`;
  const pencilFilterId = `${uid}-pencil-grain`;
  const hatHatchId = `${uid}-hat-hatch`;
  const shadeHatchId = `${uid}-shade-hatch`;

  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      animate={shouldAnimate ? { y: [0, -1.8, 0] } : undefined}
      transition={shouldAnimate ? { duration: 3, repeat: Infinity, ease: 'easeInOut' } : undefined}
      className="shrink-0 overflow-visible"
    >
      <defs>
        {/* Subtle organic hand-drawn pencil grain without blurring small 22px icons */}
        <filter id={pencilFilterId} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.16"
            numOctaves="2"
            seed="7"
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="0.55"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>

        {/* Bright drawing-paper white body shading */}
        <linearGradient id={paperGradId} x1="10" y1="16" x2="38" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#F7F6F2" />
          <stop offset="100%" stopColor="#E5E3DC" />
        </linearGradient>

        {/* Colored-pencil red Christmas hat shading */}
        <linearGradient id={hatRedGradId} x1="12" y1="4" x2="37" y2="19" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F87171" />
          <stop offset="48%" stopColor="#EF4444" />
          <stop offset="100%" stopColor="#B91C1C" />
        </linearGradient>

        {/* White fur brim paper shading */}
        <linearGradient id={brimPaperId} x1="9" y1="15" x2="35" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#EBE9E2" />
        </linearGradient>

        {/* Diagonal graphite pencil shading pattern */}
        <pattern id={shadeHatchId} width="3" height="3" patternTransform="rotate(38)" patternUnits="userSpaceOnUse">
          <line x1="0" y1="0" x2="0" y2="3" stroke="#3F3F46" strokeOpacity="0.34" strokeWidth="0.7" />
        </pattern>

        {/* Diagonal colored-pencil red strokes pattern for the Santa hat */}
        <pattern id={hatHatchId} width="3.2" height="3.2" patternTransform="rotate(-32)" patternUnits="userSpaceOnUse">
          <line x1="0" y1="0" x2="0" y2="3.2" stroke="#991B1B" strokeOpacity="0.36" strokeWidth="0.8" />
        </pattern>
      </defs>

      <g filter={`url(#${pencilFilterId})`}>
        {/* Soft white paper backing halo so dark graphite outlines stay crisp on dark backgrounds */}
        <path
          d="M10.4 26.8C10.2 21.1 13.8 17.3 19.6 17.1H28.4C34.2 17.3 37.8 21.1 37.6 26.8V31.4C37.6 37.3 33.7 41.2 27.9 41.3H20.1C14.3 41.2 10.4 37.3 10.4 31.4V26.8Z"
          stroke="#FFFFFF"
          strokeOpacity="0.72"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />

        {/* White Ear Nubs (sketched) */}
        <rect
          x="5.8"
          y="24.8"
          width="4.4"
          height="8.8"
          rx="2.2"
          fill={`url(#${paperGradId})`}
          stroke="#27272A"
          strokeWidth="1.25"
        />
        <path d="M6.8 27.4L9.3 26.2M6.8 30.1L9.3 28.9M7.1 32.3L9.1 31.4" stroke="#52525B" strokeOpacity="0.55" strokeWidth="0.75" strokeLinecap="round" />

        <rect
          x="37.8"
          y="24.8"
          width="4.4"
          height="8.8"
          rx="2.2"
          fill={`url(#${paperGradId})`}
          stroke="#27272A"
          strokeWidth="1.25"
        />
        <path d="M38.7 27.4L41.2 26.2M38.7 30.1L41.2 28.9M39 32.3L41 31.4" stroke="#52525B" strokeOpacity="0.55" strokeWidth="0.75" strokeLinecap="round" />

        {/* White Robot Head */}
        <path
          d="M10.4 26.8C10.2 21.1 13.8 17.3 19.6 17.1H28.4C34.2 17.3 37.8 21.1 37.6 26.8V31.4C37.6 37.3 33.7 41.2 27.9 41.3H20.1C14.3 41.2 10.4 37.3 10.4 31.4V26.8Z"
          fill={`url(#${paperGradId})`}
        />

        {/* Pencil cross-hatching shadow along lower-right & chin */}
        <path
          d="M33.2 20.5C36.1 22.1 37.4 25.2 37.4 29.8V31.6C37.4 37 33.5 40.9 27.8 41H19.8C16.2 41 13.4 39.4 11.9 36.8C14.4 38.7 17.8 39.4 22.2 39.3C29.6 39.1 34.4 35.6 34.8 28.8C35 25.2 34.4 22.5 33.2 20.5Z"
          fill={`url(#${shadeHatchId})`}
        />

        {/* Hand-drawn double graphite pencil outline around head */}
        <path
          d="M10.4 26.8C10.2 21.1 13.8 17.3 19.6 17.1H28.4C34.2 17.3 37.8 21.1 37.6 26.8V31.4C37.6 37.3 33.7 41.2 27.9 41.3H20.1C14.3 41.2 10.4 37.3 10.4 31.4V26.8Z"
          stroke="#27272A"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M11.1 24.4C10.1 29.8 10.6 35.8 14.3 39.1C17.2 41.6 23.2 41.7 28.8 41.2C34.8 40.7 38.1 36.6 37.8 29.9"
          stroke="#3F3F46"
          strokeOpacity="0.48"
          strokeWidth="0.9"
          strokeLinecap="round"
        />

        {/* Sketched white face frame */}
        <path
          d="M14.2 23.4C14.2 22.1 15.5 21.5 18.2 21.5H29.8C32.5 21.5 33.8 22.1 33.8 23.4V31.2C33.8 33.3 32.1 34.6 29.8 34.6H18.2C15.9 34.6 14.2 33.3 14.2 31.2V23.4Z"
          fill="#FFFFFF"
          fillOpacity="0.72"
          stroke="#52525B"
          strokeOpacity="0.62"
          strokeWidth="0.95"
          strokeLinecap="round"
        />

        {/* Blinking Dark Graphite Pencil Eyes */}
        <motion.g
          animate={shouldAnimate ? { scaleY: [1, 1, 0.14, 1, 1] } : undefined}
          transition={
            shouldAnimate
              ? { duration: 4.4, repeat: Infinity, times: [0, 0.44, 0.48, 0.52, 1], ease: 'easeInOut' }
              : undefined
          }
          style={{ transformOrigin: '19.7px 27.6px' }}
        >
          <rect
            x="17.5"
            y="24.9"
            width="4.4"
            height="5.4"
            rx="2.1"
            fill="#18181B"
            stroke="#27272A"
            strokeWidth="0.9"
          />
          <circle cx="19" cy="26.5" r="0.85" fill="#FFFFFF" />
        </motion.g>

        <motion.g
          animate={shouldAnimate ? { scaleY: [1, 1, 0.14, 1, 1] } : undefined}
          transition={
            shouldAnimate
              ? { duration: 4.4, repeat: Infinity, times: [0, 0.44, 0.48, 0.52, 1], ease: 'easeInOut' }
              : undefined
          }
          style={{ transformOrigin: '28.3px 27.6px' }}
        >
          <rect
            x="26.1"
            y="24.9"
            width="4.4"
            height="5.4"
            rx="2.1"
            fill="#18181B"
            stroke="#27272A"
            strokeWidth="0.9"
          />
          <circle cx="27.6" cy="26.5" r="0.85" fill="#FFFFFF" />
        </motion.g>

        {/* Colored-pencil rosy cheek hatch marks */}
        <path
          d="M14.9 31.6L16.1 30.2M16.1 32L17.3 30.6M30.8 31.6L32 30.2M32 32L33.2 30.6"
          stroke="#EF4444"
          strokeOpacity="0.65"
          strokeWidth="0.85"
          strokeLinecap="round"
        />

        {/* Friendly graphite pencil smile */}
        <path
          d="M20.3 36.8C22 38.4 26.1 38.3 27.8 36.8"
          stroke="#18181B"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M21 37.3C22.6 38.3 25.5 38.3 27 37.3"
          stroke="#52525B"
          strokeOpacity="0.55"
          strokeWidth="0.75"
          strokeLinecap="round"
        />

        {/* Red Christmas Santa Hat (Colored-Pencil + Graphite Sketch) */}
        <g>
          {/* Red hat body */}
          <path
            d="M11.6 18.2C12.3 9.9 18.8 4.6 27 5C32.5 5.3 36.2 9.2 39.2 13.7C36.6 13.1 33.8 13.9 32 16C31.8 13.6 30.8 11.9 28.8 11.2C26.2 10.3 23 11.4 20.5 13.4L32.8 18.2H11.6Z"
            fill={`url(#${hatRedGradId})`}
          />
          {/* Colored-pencil shading strokes inside the red hat */}
          <path
            d="M11.6 18.2C12.3 9.9 18.8 4.6 27 5C32.5 5.3 36.2 9.2 39.2 13.7C36.6 13.1 33.8 13.9 32 16C31.8 13.6 30.8 11.9 28.8 11.2C26.2 10.3 23 11.4 20.5 13.4L32.8 18.2H11.6Z"
            fill={`url(#${hatHatchId})`}
          />
          {/* Light colored-pencil highlight along top curve */}
          <path
            d="M15.4 14.3C17.1 9.5 21.7 6.9 27.3 7.2"
            stroke="#FECACA"
            strokeOpacity="0.72"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          {/* Sketchy dark graphite contour over red hat */}
          <path
            d="M11.6 18.2C12.3 9.9 18.8 4.6 27 5C32.5 5.3 36.2 9.2 39.2 13.7C36.6 13.1 33.8 13.9 32 16C31.8 13.6 30.8 11.9 28.8 11.2C26.2 10.3 23 11.4 20.5 13.4"
            stroke="#27272A"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12.4 15.8C13.6 9.6 19.2 5.2 26.8 5.5"
            stroke="#3F3F46"
            strokeOpacity="0.45"
            strokeWidth="0.8"
            strokeLinecap="round"
          />

          {/* Fluffy white sketched fur brim */}
          <path
            d="M11.2 15.6C12.6 14.6 15.1 14.7 16.4 15.7C17.9 14.6 20.6 14.6 22.1 15.6C23.7 14.5 26.4 14.6 27.9 15.6C29.4 14.7 32 14.8 33.3 15.8C35.1 16.4 35.6 18.9 34.1 20.3C32.7 21.4 30.2 21.3 28.7 20.4C27.1 21.5 24.4 21.5 22.8 20.5C21.2 21.5 18.5 21.5 17 20.5C15.5 21.4 12.8 21.4 11.2 20.4C9.5 19.4 9.5 16.8 11.2 15.6Z"
            fill={`url(#${brimPaperId})`}
            stroke="#27272A"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          {/* Underside pencil shading on white brim */}
          <path
            d="M12.2 19.6L13.5 18.4M15.4 19.8L16.7 18.6M18.9 19.9L20.1 18.7M22.5 19.9L23.7 18.7M26 19.8L27.2 18.6M29.6 19.8L30.8 18.6M32.6 19.6L33.7 18.5"
            stroke="#52525B"
            strokeOpacity="0.45"
            strokeWidth="0.7"
            strokeLinecap="round"
          />

          {/* Gently swaying white sketched pom-pom */}
          <motion.g
            animate={shouldAnimate ? { rotate: [-7, 9, -7], y: [0, 1.2, 0] } : undefined}
            transition={shouldAnimate ? { duration: 2.6, repeat: Infinity, ease: 'easeInOut' } : undefined}
            style={{ transformOrigin: '36px 12px' }}
          >
            <circle
              cx="39.8"
              cy="14.2"
              r="3.45"
              fill={`url(#${paperGradId})`}
              stroke="#27272A"
              strokeWidth="1.25"
            />
            <path
              d="M38.2 16.1C39.3 16.8 40.9 16.7 41.8 15.7M37.9 12.8C38.5 11.9 39.7 11.5 40.7 11.7"
              stroke="#52525B"
              strokeOpacity="0.55"
              strokeWidth="0.75"
              strokeLinecap="round"
            />
          </motion.g>
        </g>
      </g>
    </motion.svg>
  );
}

function SketchedDivider() {
  return (
    <svg
      viewBox="0 0 360 8"
      preserveAspectRatio="none"
      className="w-full h-2 shrink-0 pointer-events-none"
      aria-hidden="true"
    >
      <path
        d="M4 4.2C64 2.8 122 5.4 182 3.9C242 2.4 300 5.1 356 3.7"
        stroke="#27272A"
        strokeOpacity="0.28"
        strokeWidth="1.35"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M12 5.4C96 4.1 190 6 348 4.9"
        stroke="#52525B"
        strokeOpacity="0.16"
        strokeWidth="0.85"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function BlizzBotWidget({
  apps,
  currentView,
  userName,
  hidden = false,
}: BlizzBotWidgetProps) {
  const prefersReducedMotion = useReducedMotion();
  const { currency, currencyInfo, formatPrice } = usePreferences();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<BlizzMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [awaitingFirstToken, setAwaitingFirstToken] = useState(false);
  const [hasOpenedOnce, setHasOpenedOnce] = useState(false);
  const [keyboardMetrics, setKeyboardMetrics] = useState<{
    insetBottom: number;
    viewportHeight: number;
    isOpen: boolean;
  }>({
    insetBottom: 0,
    viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 720,
    isOpen: false,
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeRequestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateViewportMetrics = () => {
      const vv = window.visualViewport;
      const layoutHeight = window.innerHeight || document.documentElement.clientHeight || 720;
      const vvHeight = vv ? vv.height : layoutHeight;
      const vvOffsetTop = vv ? vv.offsetTop : 0;
      const insetBottom = Math.max(0, Math.round(layoutHeight - (vvOffsetTop + vvHeight)));
      const isOpen = insetBottom > 90 || layoutHeight - vvHeight > 90;
      setKeyboardMetrics({
        insetBottom,
        viewportHeight: Math.round(vvHeight),
        isOpen,
      });
    };

    updateViewportMetrics();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewportMetrics);
    vv?.addEventListener('scroll', updateViewportMetrics);
    window.addEventListener('resize', updateViewportMetrics);

    return () => {
      vv?.removeEventListener('resize', updateViewportMetrics);
      vv?.removeEventListener('scroll', updateViewportMetrics);
      window.removeEventListener('resize', updateViewportMetrics);
    };
  }, []);

  const catalogSummary = useMemo(() => {
    if (!apps.length) return '';
    return apps
      .slice(0, 10)
      .map((a) => {
        const pricing = getAppPricing(a);
        const priceLabel =
          pricing.type === 'paid'
            ? formatAppDisplayPrice(a, currency, formatPrice, { overrideUsd: pricing.priceUsd })
            : pricing.type === 'token'
              ? `${pricing.tokenPrice} VTX Tokens`
              : 'Free';
        return `- ${a.title} (${a.category}, ${priceLabel})`;
      })
      .join('\n');
  }, [apps, currency, formatPrice]);

  useEffect(() => {
    if (open) {
      setHasOpenedOnce(true);
      const t = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 240);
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
    return () => {
      activeRequestRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, awaitingFirstToken, open]);

  if (hidden) return null;

  const sendMessage = async (textOverride?: string) => {
    const clean = (textOverride ?? draft).trim();
    if (!clean || sending) return;

    activeRequestRef.current?.abort();
    const controller = new AbortController();
    activeRequestRef.current = controller;

    const userMsg: BlizzMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
    };
    const botMsgId = `b-${Date.now()}`;

    const historyPayload = messages
      .filter((m) => !m.isError)
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setDraft('');
    setSending(true);
    setAwaitingFirstToken(true);

    let botBubbleCreated = false;
    const appendBotText = (chunk: string) => {
      if (!chunk) return;
      if (!botBubbleCreated) {
        botBubbleCreated = true;
        setAwaitingFirstToken(false);
        setMessages((prev) => [...prev, { id: botMsgId, role: 'model', text: chunk }]);
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === botMsgId ? { ...m, text: m.text + chunk } : m))
        );
      }
    };

    try {
      const res = await fetch('/api/blizz/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          message: clean,
          history: historyPayload,
          currentView,
          userName,
          catalogSummary,
          currencyCode: currency,
          currencySymbol: currencyInfo.symbol,
          currencyName: currencyInfo.name,
          currencyRateFromUsd: currencyInfo.rateFromUsd,
          stream: true,
        }),
      });

      const contentType = res.headers.get('content-type') || '';

      if (res.ok && contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const rawEvent of events) {
            const line = rawEvent
              .split('\n')
              .find((l) => l.startsWith('data:'));
            if (!line) continue;
            const jsonText = line.slice(5).trim();
            if (!jsonText) continue;
            let payload: { delta?: string; done?: boolean; error?: string };
            try {
              payload = JSON.parse(jsonText) as { delta?: string; done?: boolean; error?: string };
            } catch {
              continue;
            }
            if (payload.error) {
              throw new Error(payload.error);
            }
            if (payload.delta) {
              appendBotText(payload.delta);
            }
          }
        }

        if (!botBubbleCreated) {
          throw new Error('Blizz hakutoa jibu. Tafadhali jaribu tena.');
        }
      } else {
        const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
        if (!res.ok || !data.reply) {
          throw new Error(data.error || 'Imeshindwa kupata jibu kutoka kwa Blizz.');
        }
        appendBotText(data.reply);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      const errText =
        err instanceof Error ? err.message : 'Kuna hitilafu kidogo. Tafadhali jaribu tena.';
      setAwaitingFirstToken(false);
      setMessages((prev) => {
        if (botBubbleCreated) {
          return prev.map((m) => (m.id === botMsgId ? { ...m, text: errText, isError: true } : m));
        }
        return [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'model',
            text: errText,
            isError: true,
          },
        ];
      });
    } finally {
      setAwaitingFirstToken(false);
      setSending(false);
      if (activeRequestRef.current === controller) {
        activeRequestRef.current = null;
      }
    }
  };

  const handleReset = () => {
    activeRequestRef.current?.abort();
    setSending(false);
    setAwaitingFirstToken(false);
    setMessages([]);
    setDraft('');
    inputRef.current?.focus();
  };

  const hasMessages = messages.length > 0;

  return (
    <>
      {/* Soft backdrop */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="blizz-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.08 : 0.22, ease: 'easeOut' }}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-black/45"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Hand-Drawn Sketchpad Chat Panel */}
      <AnimatePresence>
        {open && (
          <motion.section
            key="blizz-panel"
            role="dialog"
            aria-label="Chat na Blizz"
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 18, scale: 0.92 }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, y: 0, scale: 1 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 12, scale: 0.94 }
            }
            transition={{
              duration: prefersReducedMotion ? 0.08 : 0.28,
              ease: PANEL_EASE,
            }}
            style={{
              transformOrigin: 'calc(100% - 28px) calc(100% + 24px)',
              bottom: keyboardMetrics.isOpen
                ? `${keyboardMetrics.insetBottom + 8}px`
                : '136px',
              height: keyboardMetrics.isOpen
                ? `${Math.max(240, Math.min(520, keyboardMetrics.viewportHeight - 16))}px`
                : 'min(70dvh, 560px)',
              maxHeight: `${Math.max(240, keyboardMetrics.viewportHeight - (keyboardMetrics.isOpen ? 16 : 152))}px`,
              transition: 'bottom 160ms cubic-bezier(0.16, 1, 0.3, 1), height 160ms cubic-bezier(0.16, 1, 0.3, 1)',
              backgroundImage:
                'radial-gradient(rgba(39,39,42,0.11) 1px, transparent 1px)',
              backgroundSize: '16px 16px',
            }}
            className="fixed left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-[max(1rem,calc(50%-9.7rem))] z-50 w-[min(calc(100vw-1.5rem),400px)] rounded-[24px_28px_22px_26px] bg-[#FAF6EC] text-[#18181B] border-[2px] border-[#27272A] shadow-[6px_8px_0px_#18181B,0_24px_60px_rgba(0,0,0,0.55)] flex flex-col overflow-hidden will-change-transform"
          >
            {/* Hand-drawn pencil frame overlay that sketches in smoothly on open */}
            <svg
              aria-hidden="true"
              viewBox="0 0 400 590"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 w-full h-full z-20"
            >
              <motion.path
                d="M16 10 C120 6, 280 9, 384 11 C390 150, 391 420, 387 578 C275 583, 120 581, 13 577 C9 425, 10 155, 16 10 Z"
                fill="none"
                stroke="#3F3F46"
                strokeOpacity="0.28"
                strokeWidth="1.25"
                strokeLinecap="round"
                initial={prefersReducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.48, ease: PANEL_EASE }}
              />
              {/* Sketchy corner cross-marks */}
              <path
                d="M8 22 L22 8 M378 8 L392 22 M8 568 L22 582 M378 582 L392 568"
                stroke="#EF4444"
                strokeOpacity="0.45"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </svg>

            {/* Header */}
            <div className="relative z-10 px-4 pt-3.5 pb-2 flex items-center justify-between gap-2 shrink-0 bg-[#FAF6EC]/90">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-[14px_18px_15px_16px] bg-white border-[1.5px] border-[#27272A]/80 shadow-[2px_2px_0px_#27272A] flex items-center justify-center shrink-0">
                  <BlizzAvatar size={34} animated uid="blizz-header" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-[16px] font-extrabold text-[#18181B] tracking-tight truncate leading-tight">
                    Blizz
                  </h2>
                  <p className="text-[11.5px] font-medium text-[#52525B] truncate mt-0.5">
                    Msaidizi wa Vortex
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {hasMessages && (
                  <button
                    type="button"
                    onClick={handleReset}
                    aria-label="Anza upya mazungumzo"
                    title="Anza upya"
                    className="w-11 h-11 rounded-full flex items-center justify-center text-[#3F3F46] hover:text-[#18181B] hover:bg-[#27272A]/10 transition-colors"
                  >
                    <RotateCcw className="w-[18px] h-[18px]" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Funga Blizz"
                  className="w-11 h-11 rounded-full flex items-center justify-center text-[#3F3F46] hover:text-[#18181B] hover:bg-[#27272A]/10 transition-colors"
                >
                  <X className="w-[19px] h-[19px]" />
                </button>
              </div>
            </div>

            <SketchedDivider />

            {/* Body: Sketchbook Welcome OR Chat Feed */}
            <div
              ref={scrollRef}
              className="relative z-10 flex-1 overflow-y-auto px-4 py-3 flex flex-col scroll-smooth"
            >
              {!hasMessages ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-3 gap-4">
                  <div className="relative p-3 rounded-full bg-white/80 border-[1.5px] border-dashed border-[#27272A]/45">
                    <BlizzAvatar size={88} animated uid="blizz-hero" />
                  </div>

                  <div className="space-y-1 max-w-[265px]">
                    <h3 className="text-xl font-extrabold text-[#18181B] tracking-tight">
                      Mambo{userName ? `, ${userName.split(' ')[0]}` : ''}!
                    </h3>
                    <p className="text-[13px] leading-relaxed text-[#3F3F46]">
                      Mimi ni <span className="font-bold text-[#18181B]">Blizz</span>. Niulize chochote kuhusu apps, VIP, malipo, au jinsi ya kutumia soko.
                    </p>
                  </div>

                  <div className="w-full grid grid-cols-2 gap-2.5 pt-1">
                    {QUICK_PROMPTS.map(({ label, icon: Icon }) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => void sendMessage(label)}
                        className="min-h-[44px] p-3 rounded-[14px_18px_15px_17px] bg-white hover:bg-[#FEF2F2] text-left transition-all active:translate-x-[1px] active:translate-y-[1px] active:shadow-none border-[1.5px] border-[#27272A]/85 shadow-[2px_3px_0px_#27272A] flex flex-col gap-1.5"
                      >
                        <Icon className="w-4 h-4 text-[#DC2626]" />
                        <span className="text-[12px] font-bold text-[#18181B] leading-snug">
                          {label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 pb-2 mt-auto">
                  {messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    return (
                      <motion.div
                        key={msg.id}
                        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.16, ease: PANEL_EASE }}
                        className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}
                      >
                        {!isUser && (
                          <div className="w-7 h-7 rounded-[10px_12px_9px_11px] bg-white border-[1.25px] border-[#27272A]/75 shadow-[1px_2px_0px_#27272A] flex items-center justify-center shrink-0 mb-0.5">
                            <BlizzAvatar size={21} animated={false} uid={`msg-${msg.id}`} />
                          </div>
                        )}
                        <div
                          className={`max-w-[82%] px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words border-[1.5px] ${
                            isUser
                              ? 'rounded-[18px_16px_6px_18px] bg-[#DCFCE7] border-[#1F2937] text-[#052E16] font-medium shadow-[2px_3px_0px_#1F2937]'
                              : msg.isError
                                ? 'rounded-[16px_18px_18px_6px] bg-[#FEE2E2] border-[#991B1B] text-[#7F1D1D] shadow-[2px_3px_0px_rgba(153,27,27,0.3)]'
                                : 'rounded-[16px_18px_18px_6px] bg-white border-[#27272A]/85 text-[#18181B] shadow-[2px_3px_0px_rgba(39,39,42,0.22)]'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </motion.div>
                    );
                  })}

                  {awaitingFirstToken && (
                    <motion.div
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex items-end gap-2 justify-start"
                    >
                      <div className="w-7 h-7 rounded-[10px_12px_9px_11px] bg-white border-[1.25px] border-[#27272A]/75 shadow-[1px_2px_0px_#27272A] flex items-center justify-center shrink-0 mb-0.5">
                        <BlizzAvatar size={21} animated uid="blizz-typing" />
                      </div>
                      <div className="px-4 py-3 rounded-[16px_18px_18px_6px] bg-white border-[1.5px] border-[#27272A]/85 shadow-[2px_3px_0px_rgba(39,39,42,0.22)] flex items-center gap-1.5">
                        {[0, 1, 2].map((idx) => (
                          <motion.span
                            key={idx}
                            className="w-1.5 h-1.5 rounded-full bg-[#27272A]"
                            animate={
                              prefersReducedMotion
                                ? undefined
                                : { y: [0, -3.5, 0], opacity: [0.35, 1, 0.35] }
                            }
                            transition={{
                              duration: 0.75,
                              repeat: Infinity,
                              delay: idx * 0.14,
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

            <SketchedDivider />

            {/* Sketchbook Composer Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
              className="relative z-10 px-4 pb-3.5 pt-2 shrink-0 flex items-center gap-2.5 bg-[#FAF6EC]/95"
            >
              <input
                ref={inputRef}
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onFocus={() => {
                  window.setTimeout(() => {
                    if (scrollRef.current) {
                      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
                    }
                  }, 180);
                }}
                placeholder="Muulize Blizz..."
                maxLength={1000}
                disabled={sending}
                className="flex-1 min-w-0 h-11 px-4 rounded-[18px_14px_17px_15px] bg-white border-[1.5px] border-[#27272A]/85 text-[13.5px] text-[#18181B] placeholder:text-[#71717A] outline-none focus:border-[#18181B] shadow-[inset_1px_2px_0px_rgba(39,39,42,0.06)] transition-colors disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                aria-label="Tuma ujumbe kwa Blizz"
                className="w-11 h-11 rounded-full bg-[#EF4444] hover:bg-[#DC2626] text-white border-[1.5px] border-[#18181B] shadow-[2px_2px_0px_#18181B] flex items-center justify-center shrink-0 transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-40"
              >
                <Send className="w-[17px] h-[17px] -translate-x-[1px] translate-y-[0.5px]" />
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Animated Mini Floating Bot Button with Christmas Hat (tucks away when mobile keyboard is open) */}
      {!(open && keyboardMetrics.isOpen) && (
      <motion.button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? 'Funga Blizz' : 'Chat na Blizz'}
        aria-expanded={open}
        title="Blizz"
        initial={prefersReducedMotion ? { opacity: 0 } : { scale: 0.78, opacity: 0 }}
        animate={{
          scale: 1,
          opacity: 1,
          y: open || prefersReducedMotion ? 0 : [0, -4, 0],
        }}
        transition={{
          scale: { type: 'spring', stiffness: 420, damping: 24 },
          opacity: { duration: 0.22 },
          y:
            open || prefersReducedMotion
              ? { duration: 0.18 }
              : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' },
        }}
        whileHover={prefersReducedMotion ? undefined : { scale: 1.07 }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.93 }}
        className="fixed bottom-[84px] right-5 sm:right-[max(1rem,calc(50%-9.7rem))] z-50 w-12 h-12 rounded-full bg-[#111822]/85 backdrop-blur-xl shadow-[0_12px_30px_rgba(0,0,0,0.6),0_0_22px_rgba(239,68,68,0.22),0_0_16px_rgba(16,185,129,0.22)] border-0 flex items-center justify-center"
        style={{ WebkitBackdropFilter: 'blur(22px)' }}
      >
        {!open && !hasOpenedOnce && !prefersReducedMotion && (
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
      )}
    </>
  );
}
