import { Wifi } from 'lucide-react';
import {
  buildCardDisplayGroups,
  detectCardBrand,
  passesLuhnCheck,
  stripCardDigits,
  type CardBrandId,
} from '../lib/cardBrand';

interface CardBrandLogoProps {
  brandId: CardBrandId;
  size?: 'sm' | 'lg';
}

/**
 * Crisp inline vector network badges that match the detected IIN/BIN card type immediately.
 */
export function CardBrandLogo({ brandId, size = 'lg' }: CardBrandLogoProps) {
  const isSm = size === 'sm';

  switch (brandId) {
    case 'visa':
      return (
        <span
          className={`inline-flex items-center justify-center font-black italic tracking-tight text-white select-none ${
            isSm ? 'text-[11px] px-1.5 h-5 rounded bg-[#1434CB]' : 'text-lg sm:text-xl px-2.5 h-8 rounded-lg bg-[#1434CB]/90 shadow-sm'
          }`}
          aria-label="Visa"
        >
          VISA
        </span>
      );

    case 'mastercard':
      return (
        <span
          className={`inline-flex items-center shrink-0 select-none ${isSm ? '' : 'px-1'}`}
          aria-label="Mastercard"
        >
          <span className={`${isSm ? 'w-3.5 h-3.5' : 'w-7 h-7'} rounded-full bg-[#EB001B] inline-block`} />
          <span
            className={`${isSm ? 'w-3.5 h-3.5 -ml-1.5' : 'w-7 h-7 -ml-3'} rounded-full bg-[#F79E1B]/95 inline-block mix-blend-screen`}
          />
        </span>
      );

    case 'amex':
      return (
        <span
          className={`inline-flex items-center justify-center font-extrabold tracking-wide text-white border border-white/25 bg-[#006FCF] select-none ${
            isSm ? 'text-[9px] px-1.5 h-5 rounded' : 'text-[11px] px-2.5 h-8 rounded-lg leading-none'
          }`}
          aria-label="American Express"
        >
          AMEX
        </span>
      );

    case 'discover':
      return (
        <span
          className={`inline-flex items-center gap-0.5 font-extrabold tracking-tight text-white select-none ${
            isSm ? 'text-[9px] px-1.5 h-5 rounded bg-[#1C1917] border border-[#F97316]/50' : 'text-xs px-2.5 h-8 rounded-lg bg-[#1C1917]/90 border border-[#F97316]/45'
          }`}
          aria-label="Discover"
        >
          <span>DISC</span>
          <span className={`${isSm ? 'w-2 h-2' : 'w-3 h-3'} rounded-full bg-[#F97316] inline-block`} />
          <span>VER</span>
        </span>
      );

    case 'unionpay':
      return (
        <span
          className={`inline-flex items-center overflow-hidden rounded font-bold text-white select-none ${
            isSm ? 'text-[8px] h-5' : 'text-[10px] h-8 rounded-lg'
          }`}
          aria-label="UnionPay"
        >
          <span className="h-full px-1.5 flex items-center bg-[#E21836]">U</span>
          <span className="h-full px-1.5 flex items-center bg-[#00447C]">P</span>
          <span className="h-full px-1.5 flex items-center bg-[#007B84]">ay</span>
        </span>
      );

    case 'jcb':
      return (
        <span
          className={`inline-flex items-center gap-0.5 font-extrabold text-white select-none ${
            isSm ? 'text-[9px] h-5' : 'text-[11px] h-8'
          }`}
          aria-label="JCB"
        >
          <span className="h-full px-1.5 rounded bg-[#0E4C96] flex items-center">J</span>
          <span className="h-full px-1.5 rounded bg-[#E21836] flex items-center">C</span>
          <span className="h-full px-1.5 rounded bg-[#007B40] flex items-center">B</span>
        </span>
      );

    case 'verve':
      return (
        <span
          className={`inline-flex items-center gap-1 font-extrabold tracking-tight text-white bg-[#00425F] border border-white/15 select-none ${
            isSm ? 'text-[9px] px-1.5 h-5 rounded' : 'text-xs px-2.5 h-8 rounded-lg'
          }`}
          aria-label="Verve"
        >
          <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
          VERVE
        </span>
      );

    default:
      return (
        <span
          className={`inline-flex items-center justify-center font-semibold tracking-wider text-white/80 bg-white/[0.08] border border-white/15 select-none ${
            isSm ? 'text-[9px] px-1.5 h-5 rounded' : 'text-[10px] px-2.5 h-7 rounded-lg'
          }`}
          aria-label="Card"
        >
          CARD
        </span>
      );
  }
}

interface VirtualCardPreviewProps {
  cardNumber: string;
  cardExpiry: string;
  cardholderName: string;
  headerLabel: string;
  headerBadge?: string;
  oneTapEnabled?: boolean;
  flipped?: boolean;
  cvvEnteredCount?: number;
  cvvMaxLength?: number;
  onChangeMethod?: () => void;
}

/**
 * Dynamic dark-luxury EMV card surface that morphs its color palette, glow,
 * and brand logo live as the user types their card number, and smoothly flips
 * to reveal the signature & security code strip while editing CVV/CID.
 */
export function VirtualCardPreview({
  cardNumber,
  cardExpiry,
  cardholderName,
  headerLabel,
  headerBadge,
  oneTapEnabled,
  flipped = false,
  cvvEnteredCount = 0,
  cvvMaxLength = 3,
  onChangeMethod,
}: VirtualCardPreviewProps) {
  const brand = detectCardBrand(cardNumber);
  const digits = stripCardDigits(cardNumber);
  const valid = passesLuhnCheck(cardNumber);
  const displayNumber = buildCardDisplayGroups(cardNumber);
  const cvvMask =
    '•'.repeat(Math.min(cvvEnteredCount, cvvMaxLength)) +
    '◦'.repeat(Math.max(0, cvvMaxLength - cvvEnteredCount));

  return (
    <section
      className="order-1 lg:order-none flex-[1.35] lg:flex-[1.5] min-h-0 relative"
      style={{ perspective: '1100px' }}
    >
      <div
        className="relative w-full h-full transition-transform duration-500 ease-out"
        style={{
          transformStyle: 'preserve-3d',
          transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
        }}
      >
        {/* Front Face */}
        <div
          className={`absolute inset-0 rounded-[24px] p-4 sm:p-5 border border-white/[0.11] flex flex-col justify-between overflow-hidden transition-colors duration-300 ${brand.gradientClass}`}
          style={{ backfaceVisibility: 'hidden' }}
        >
          {/* Subtle dynamic brand glow */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full blur-3xl transition-colors duration-300 ${brand.glowClass}`}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -left-10 w-40 h-40 rounded-full bg-white/[0.04] blur-2xl"
          />

          {/* Top Row: Context + Contactless + Detected Brand Badge */}
          <div className="relative flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-medium text-white/90 truncate">{headerLabel}</span>
              {headerBadge && (
                <span className="text-[10px] font-semibold text-[#4ADE80] shrink-0">{headerBadge}</span>
              )}
            </div>
            <button
              type="button"
              onClick={onChangeMethod}
              title="Change payment method"
              className="flex items-center gap-2 shrink-0 hover:opacity-90 transition-opacity"
            >
              <Wifi className="w-4 h-4 text-white/55 rotate-90" aria-hidden="true" />
              <CardBrandLogo brandId={brand.id} size="lg" />
            </button>
          </div>

          {/* Middle Row: Metallic EMV Chip + Live Formatted Digits */}
          <div className="relative space-y-2.5">
            <div className="flex items-center justify-between">
              <svg
                width="34"
                height="25"
                viewBox="0 0 36 26"
                fill="none"
                className="shrink-0 opacity-95"
                aria-hidden="true"
              >
                <rect
                  x="0.75"
                  y="0.75"
                  width="34.5"
                  height="24.5"
                  rx="4.5"
                  fill="url(#chipGrad)"
                  stroke="#E5E7EB"
                  strokeOpacity="0.35"
                  strokeWidth="1.2"
                />
                <path d="M1 9.5H12M24 9.5H35M1 16.5H12M24 16.5H35M12 1V25M24 1V25" stroke="#1F2937" strokeOpacity="0.45" strokeWidth="1" />
                <defs>
                  <linearGradient id="chipGrad" x1="0" y1="0" x2="36" y2="26" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#F3E7C4" />
                    <stop offset="0.5" stopColor="#C9B174" />
                    <stop offset="1" stopColor="#8F7840" />
                  </linearGradient>
                </defs>
              </svg>
              <span className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${brand.accentTextClass}`}>
                {digits.length > 0 ? brand.label : 'Enter Card Number'}
              </span>
            </div>

            <p
              className="text-[17px] sm:text-[21px] font-mono-nums font-semibold tracking-[0.11em] text-white tabular-nums truncate"
              aria-live="polite"
            >
              {displayNumber}
            </p>
          </div>

          {/* Bottom Row: Cardholder + Expiry + Status */}
          <div className="relative flex items-end justify-between gap-3 pt-1">
            <div className="min-w-0">
              <p className="text-[9px] uppercase tracking-[0.14em] text-white/45">Cardholder</p>
              <p className="text-xs font-medium text-white/90 truncate uppercase">
                {cardholderName || 'VORTEX MEMBER'}
              </p>
            </div>
            <div className="flex items-end gap-4 shrink-0">
              {oneTapEnabled && (
                <span className="text-[10px] font-semibold text-[#4ADE80] leading-none pb-0.5">
                  1-Tap Ready
                </span>
              )}
              <div className="text-right">
                <p className="text-[9px] uppercase tracking-[0.14em] text-white/45">Valid Thru</p>
                <p className="text-xs font-mono-nums font-medium text-white/90">
                  {cardExpiry || 'MM/YY'}
                </p>
              </div>
              {digits.length >= 13 && (
                <span
                  className={`w-2 h-2 rounded-full mb-1 shrink-0 ${
                    valid ? 'bg-[#4ADE80]' : 'bg-[#FBBF24]'
                  }`}
                  title={valid ? 'Valid card checksum' : 'Check card number'}
                />
              )}
            </div>
          </div>
        </div>

        {/* Back Face (Magnetic Stripe + Masked Security Code Panel) */}
        <div
          className={`absolute inset-0 rounded-[24px] border border-white/[0.11] flex flex-col justify-between overflow-hidden ${brand.gradientClass}`}
          style={{
            backfaceVisibility: 'hidden',
            transform: 'rotateY(180deg)',
          }}
        >
          <div className="pt-4">
            <div className="w-full h-9 sm:h-10 bg-black/90 border-y border-white/[0.06]" />
          </div>

          <div className="px-4 sm:px-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex-1 h-8 rounded-md bg-[repeating-linear-gradient(135deg,#e5e7eb,#e5e7eb_6px,#d1d5db_6px,#d1d5db_12px)] opacity-90 flex items-center justify-end pr-2.5">
                <span className="text-[10px] italic text-black/45 font-medium select-none">
                  Authorized Signature
                </span>
              </div>
              <div className="w-16 h-8 rounded-md bg-white text-black flex flex-col items-center justify-center shrink-0">
                <span className="text-[7px] uppercase tracking-wider font-semibold text-black/55 leading-none">
                  {cvvMaxLength === 4 ? 'CID' : 'CVV'}
                </span>
                <span className="text-xs font-mono-nums font-bold tracking-[0.16em] leading-tight">
                  {cvvMask}
                </span>
              </div>
            </div>
            <p className="text-[10px] text-white/50 leading-snug">
              Your security code is never saved, logged, or stored after verification.
            </p>
          </div>

          <div className="px-4 sm:px-5 pb-4 flex items-center justify-between">
            <span className="text-[10px] font-mono-nums text-white/45 tracking-wider">
              {digits.length >= 4 ? `•••• ${digits.slice(-4)}` : 'VORTEX SECURE'}
            </span>
            <CardBrandLogo brandId={brand.id} size="sm" />
          </div>
        </div>
      </div>
    </section>
  );
}
