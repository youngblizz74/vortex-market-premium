import { CreditCard, Landmark, Smartphone, Wallet } from 'lucide-react';
import {
  MOBILE_MONEY_METHODS,
  type MobileMoneyBrand,
  type PaymentMethodKind,
} from '../lib/paymentMethods';

interface PaymentMethodIconProps {
  kind: PaymentMethodKind;
  mobileBrand?: MobileMoneyBrand;
  iconSrc?: string;
  iconCircle?: boolean;
  iconScale?: string;
  size?: 'xs' | 'sm' | 'md' | 'card';
  className?: string;
}

const MOBILE_BRAND_META: Record<MobileMoneyBrand, { bg: string; fg: string; text: string }> = {
  mpesa: { bg: 'bg-[#16A34A]', fg: 'text-white', text: 'M' },
  airtel: { bg: 'bg-[#DC2626]', fg: 'text-white', text: 'A' },
  tigo: { bg: 'bg-[#FACC15]', fg: 'text-[#1E3A8A]', text: 'yas' },
  halopesa: { bg: 'bg-[#F97316]', fg: 'text-white', text: 'H' },
  tpesa: { bg: 'bg-[#000000]', fg: 'text-[#FACC15]', text: 'TP' },
  mtn: { bg: 'bg-[#FACC15]', fg: 'text-[#111111]', text: 'MTN' },
  orange: { bg: 'bg-[#EA580C]', fg: 'text-white', text: 'O' },
};

function resolveCarrierAsset(mobileBrand?: MobileMoneyBrand) {
  if (!mobileBrand) return undefined;
  return MOBILE_MONEY_METHODS.find((m) => m.mobileBrand === mobileBrand);
}

export function PaymentMethodIcon({
  kind,
  mobileBrand,
  iconSrc,
  iconCircle,
  iconScale,
  size = 'sm',
  className = '',
}: PaymentMethodIconProps) {
  const carrierAsset = resolveCarrierAsset(mobileBrand);
  const resolvedSrc = iconSrc || carrierAsset?.iconSrc;
  const resolvedCircle = iconCircle ?? carrierAsset?.iconCircle;
  const resolvedScale = iconScale || carrierAsset?.iconScale || '';

  // Render real attached brand logo images cleanly with rounded frame & tight crop
  if (resolvedSrc) {
    const sizeClasses =
      size === 'card'
        ? 'w-10 h-10 rounded-[12px]'
        : size === 'xs'
          ? 'w-7 h-7 rounded-[9px]'
          : size === 'md'
            ? 'w-10 h-10 rounded-[12px]'
            : 'w-9 h-9 rounded-[11px]';
    const shapeClass = resolvedCircle ? 'rounded-full' : sizeClasses.split(' ').pop();
    const baseSize =
      size === 'card'
        ? 'w-10 h-10'
        : size === 'xs'
          ? 'w-7 h-7'
          : size === 'md'
            ? 'w-10 h-10'
            : 'w-9 h-9';

    return (
      <span
        className={`${baseSize} ${shapeClass} overflow-hidden inline-flex items-center justify-center shrink-0 bg-[#1A1A1A] ring-1 ring-white/10 ${className}`}
      >
        <img
          src={resolvedSrc}
          alt={carrierAsset?.fullName || 'Payment method logo'}
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover ${resolvedScale}`}
        />
      </span>
    );
  }

  if (size === 'card') {
    if (kind === 'card') {
      return (
        <span className={`inline-flex items-center shrink-0 ${className}`} aria-label="Mastercard / Visa">
          <span className="w-6 h-6 rounded-full bg-[#EB001B] inline-block" />
          <span className="w-6 h-6 rounded-full bg-[#F79E1B]/95 -ml-2.5 inline-block mix-blend-screen" />
        </span>
      );
    }
    if (kind === 'mobile_money') {
      // Crisp 2x2 mini preview or Yas/Airtel/M-Pesa fallback badge
      return (
        <span className={`w-10 h-10 rounded-[12px] bg-[#16A34A] text-white text-[10px] font-bold flex items-center justify-center tracking-tight shrink-0 ${className}`}>
          <Smartphone className="w-4 h-4" />
        </span>
      );
    }
    if (kind === 'paypal') {
      return (
        <span className={`w-10 h-7 rounded-lg bg-[#0070BA] text-white text-sm font-extrabold italic flex items-center justify-center shrink-0 ${className}`}>
          P
        </span>
      );
    }
    if (kind === 'crypto') {
      return (
        <span className={`w-10 h-7 rounded-lg bg-[#26A17B] text-white text-[11px] font-bold flex items-center justify-center shrink-0 ${className}`}>
          ₮
        </span>
      );
    }
    if (kind === 'bank') {
      return (
        <span className={`w-10 h-7 rounded-lg bg-[#27272A] text-white flex items-center justify-center shrink-0 ${className}`}>
          <Landmark className="w-4 h-4" />
        </span>
      );
    }
    return (
      <span className={`w-10 h-7 rounded-lg bg-white text-black text-[10px] font-bold flex items-center justify-center shrink-0 ${className}`}>
        Pay
      </span>
    );
  }

  const dim =
    size === 'xs'
      ? 'w-7 h-7 rounded-[9px] text-[10px]'
      : size === 'md'
        ? 'w-10 h-10 rounded-[12px] text-xs'
        : 'w-9 h-9 rounded-[11px] text-[11px]';

  if (kind === 'mobile_money' && mobileBrand) {
    const meta = MOBILE_BRAND_META[mobileBrand];
    return (
      <span
        className={`${dim} ${meta.bg} ${meta.fg} font-extrabold inline-flex items-center justify-center shrink-0 tracking-tighter ${className}`}
      >
        {meta.text}
      </span>
    );
  }

  switch (kind) {
    case 'card':
      return (
        <span className={`${dim} bg-[#1E1E1E] border border-white/10 inline-flex items-center justify-center shrink-0 ${className}`}>
          <span className="inline-flex items-center">
            <span className="w-3 h-3 rounded-full bg-[#EB001B]" />
            <span className="w-3 h-3 rounded-full bg-[#F79E1B] -ml-1.5" />
          </span>
        </span>
      );
    case 'mobile_money': {
      // Show attached M-Pesa / Yas icon preview on the Mobile Money hub tile
      const mpesaSrc = MOBILE_MONEY_METHODS[0]?.iconSrc;
      if (mpesaSrc) {
        return (
          <span className={`${dim} overflow-hidden inline-flex items-center justify-center shrink-0 bg-[#DC2626] ring-1 ring-white/10 rounded-full ${className}`}>
            <img
              src={mpesaSrc}
              alt="Mobile Money"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover scale-[1.28]"
            />
          </span>
        );
      }
      return (
        <span className={`${dim} bg-[#16A34A] text-white font-bold inline-flex items-center justify-center shrink-0 ${className}`}>
          <Smartphone className="w-3.5 h-3.5" />
        </span>
      );
    }
    case 'paypal':
      return (
        <span className={`${dim} bg-[#0070BA] text-white font-extrabold italic inline-flex items-center justify-center shrink-0 ${className}`}>
          P
        </span>
      );
    case 'bank':
      return (
        <span className={`${dim} bg-[#2C2C2E] text-white border border-white/10 inline-flex items-center justify-center shrink-0 ${className}`}>
          <Landmark className="w-3.5 h-3.5" />
        </span>
      );
    case 'crypto':
      return (
        <span className={`${dim} bg-[#26A17B] text-white font-bold inline-flex items-center justify-center shrink-0 ${className}`}>
          ₮
        </span>
      );
    case 'wallet':
      return (
        <span className={`${dim} bg-white text-black font-bold inline-flex items-center justify-center shrink-0 ${className}`}>
          <Wallet className="w-3.5 h-3.5" />
        </span>
      );
    default:
      return (
        <span className={`${dim} bg-[#262626] text-white border border-white/10 inline-flex items-center justify-center shrink-0 ${className}`}>
          <CreditCard className="w-3.5 h-3.5" />
        </span>
      );
  }
}
