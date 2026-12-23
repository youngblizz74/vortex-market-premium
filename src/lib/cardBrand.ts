export type CardBrandId =
  | 'visa'
  | 'mastercard'
  | 'amex'
  | 'discover'
  | 'unionpay'
  | 'jcb'
  | 'verve'
  | 'generic';

export interface CardBrandMeta {
  id: CardBrandId;
  label: string;
  cvvLength: 3 | 4;
  maxDigits: number;
  gradientClass: string;
  glowClass: string;
  accentTextClass: string;
  badgeHint: string;
}

export const CARD_BRAND_MAP: Record<CardBrandId, CardBrandMeta> = {
  visa: {
    id: 'visa',
    label: 'Visa',
    cvvLength: 3,
    maxDigits: 16,
    gradientClass: 'bg-[linear-gradient(135deg,#0B1F4B_0%,#0F172A_55%,#050914_100%)]',
    glowClass: 'bg-[#3B82F6]/25',
    accentTextClass: 'text-[#93C5FD]',
    badgeHint: 'VISA',
  },
  mastercard: {
    id: 'mastercard',
    label: 'Mastercard',
    cvvLength: 3,
    maxDigits: 16,
    gradientClass: 'bg-[linear-gradient(135deg,#2A1412_0%,#181214_55%,#0A090B_100%)]',
    glowClass: 'bg-[#F97316]/20',
    accentTextClass: 'text-[#FDBA74]',
    badgeHint: 'MC',
  },
  amex: {
    id: 'amex',
    label: 'American Express',
    cvvLength: 4,
    maxDigits: 15,
    gradientClass: 'bg-[linear-gradient(135deg,#0D3340_0%,#0B1F2A_55%,#060E14_100%)]',
    glowClass: 'bg-[#06B6D4]/22',
    accentTextClass: 'text-[#67E8F9]',
    badgeHint: 'AMEX',
  },
  discover: {
    id: 'discover',
    label: 'Discover',
    cvvLength: 3,
    maxDigits: 16,
    gradientClass: 'bg-[linear-gradient(135deg,#331C0A_0%,#1A1310_55%,#0B0908_100%)]',
    glowClass: 'bg-[#FB923C]/22',
    accentTextClass: 'text-[#FDBA74]',
    badgeHint: 'DISC',
  },
  unionpay: {
    id: 'unionpay',
    label: 'UnionPay',
    cvvLength: 3,
    maxDigits: 19,
    gradientClass: 'bg-[linear-gradient(135deg,#0B2E2F_0%,#0F1A24_55%,#080B10_100%)]',
    glowClass: 'bg-[#14B8A6]/22',
    accentTextClass: 'text-[#5EEAD4]',
    badgeHint: 'UP',
  },
  jcb: {
    id: 'jcb',
    label: 'JCB',
    cvvLength: 3,
    maxDigits: 16,
    gradientClass: 'bg-[linear-gradient(135deg,#122922_0%,#11191D_55%,#080B0E_100%)]',
    glowClass: 'bg-[#10B981]/22',
    accentTextClass: 'text-[#6EE7B7]',
    badgeHint: 'JCB',
  },
  verve: {
    id: 'verve',
    label: 'Verve',
    cvvLength: 3,
    maxDigits: 19,
    gradientClass: 'bg-[linear-gradient(135deg,#0B262B_0%,#101A1D_55%,#070A0C_100%)]',
    glowClass: 'bg-[#EF4444]/18',
    accentTextClass: 'text-[#FCA5A5]',
    badgeHint: 'VERVE',
  },
  generic: {
    id: 'generic',
    label: 'Card',
    cvvLength: 3,
    maxDigits: 19,
    gradientClass: 'bg-[linear-gradient(140deg,#2B2B2E_0%,#141416_52%,#0A0A0C_100%)]',
    glowClass: 'bg-white/[0.08]',
    accentTextClass: 'text-[#D4D4D8]',
    badgeHint: 'CARD',
  },
};

export function stripCardDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

/**
 * Identify card network strictly from standard IIN/BIN prefix digits.
 */
export function detectCardBrand(rawInput: string): CardBrandMeta {
  const digits = stripCardDigits(rawInput);
  if (!digits) return CARD_BRAND_MAP.generic;

  // Verve (check before Mastercard / Discover overlaps)
  if (
    /^506(099|1\d\d)/.test(digits) ||
    /^6500(0[2-9]|1\d|2[0-7])/.test(digits) ||
    /^507(8[6-9]\d|9[0-6]\d)/.test(digits)
  ) {
    return CARD_BRAND_MAP.verve;
  }

  // Visa
  if (/^4/.test(digits)) {
    return CARD_BRAND_MAP.visa;
  }

  // American Express
  if (/^3[47]/.test(digits)) {
    return CARD_BRAND_MAP.amex;
  }

  // JCB (3528-3589)
  if (/^35(2[89]|[3-8]\d)/.test(digits)) {
    return CARD_BRAND_MAP.jcb;
  }

  // Mastercard (51-55 or 2221-2720)
  if (
    /^5[1-5]/.test(digits) ||
    /^(222[1-9]|22[3-9]\d|2[3-6]\d\d|27[01]\d|2720)/.test(digits)
  ) {
    return CARD_BRAND_MAP.mastercard;
  }

  // UnionPay (62)
  if (/^62/.test(digits)) {
    return CARD_BRAND_MAP.unionpay;
  }

  // Discover (6011, 65, 644-649)
  if (/^(6011|65|64[4-9])/.test(digits)) {
    return CARD_BRAND_MAP.discover;
  }

  return CARD_BRAND_MAP.generic;
}

/**
 * Format card number cleanly (4-6-5 for Amex, 4-4-4-4 for other networks).
 */
export function formatCardNumber(rawInput: string): string {
  const brand = detectCardBrand(rawInput);
  const digits = stripCardDigits(rawInput).slice(0, brand.maxDigits);
  if (brand.id === 'amex') {
    const p1 = digits.slice(0, 4);
    const p2 = digits.slice(4, 10);
    const p3 = digits.slice(10, 15);
    return [p1, p2, p3].filter(Boolean).join(' ');
  }
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function formatCardExpiry(rawInput: string): string {
  const digits = rawInput.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function isValidExpiry(formatted: string): boolean {
  const match = formatted.match(/^(\d{2})\/(\d{2})$/);
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return false;
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  return year > currentYear || (year === currentYear && month >= currentMonth);
}

/**
 * Standard Luhn mod-10 checksum validation for card numbers.
 */
export function passesLuhnCheck(rawInput: string): boolean {
  const digits = stripCardDigits(rawInput);
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

/**
 * Safely display partial typed card number or masked placeholder inside virtual card preview.
 */
export function buildCardDisplayGroups(rawInput: string): string {
  const brand = detectCardBrand(rawInput);
  const digits = stripCardDigits(rawInput);
  if (!digits) {
    return brand.id === 'amex' ? '••••  ••••••  •••••' : '••••  ••••  ••••  ••••';
  }
  return formatCardNumber(digits);
}
