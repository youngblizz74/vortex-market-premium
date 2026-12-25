export type PaymentMethodKind =
  | 'card'
  | 'mobile_money'
  | 'paypal'
  | 'bank'
  | 'crypto'
  | 'wallet'
  | 'custom';

export type MobileMoneyBrand =
  | 'mpesa'
  | 'airtel'
  | 'tigo'
  | 'halopesa'
  | 'tpesa'
  | 'mtn'
  | 'orange';

export interface PaymentMethodOption {
  id: string;
  providerValue: string;
  shortName: string;
  fullName: string;
  subtitle: string;
  badgeText: string;
  kind: PaymentMethodKind;
  mobileBrand?: MobileMoneyBrand;
  iconSrc?: string;
  iconCircle?: boolean;
  iconScale?: string;
  endingHint: string;
  disconnected?: boolean;
}

export const MOBILE_MONEY_METHODS: PaymentMethodOption[] = [
  {
    id: 'mm-mpesa',
    providerValue: 'Mobile Money - M-Pesa',
    shortName: 'M-Pesa',
    fullName: 'M-Pesa',
    subtitle: 'Vodacom STK via Nexus StunPay',
    badgeText: 'Main USSD',
    kind: 'mobile_money',
    mobileBrand: 'mpesa',
    iconSrc: '/assets/aistudio/edc631a6afd2f28eebdbc9a18670f58d_73d67fc0.jpg',
    iconCircle: true,
    iconScale: 'scale-[1.28]',
    endingHint: 'M-Pesa STK',
  },
  {
    id: 'mm-airtel',
    providerValue: 'Mobile Money - Airtel Money',
    shortName: 'Airtel',
    fullName: 'Airtel Money',
    subtitle: 'Airtel STK via Nexus StunPay',
    badgeText: 'Main USSD',
    kind: 'mobile_money',
    mobileBrand: 'airtel',
    iconSrc: '/assets/aistudio/67356e4160cbfbe604d71050bbf3526e_71a619b8.jpg',
    endingHint: 'Airtel STK',
  },
  {
    id: 'mm-tigo',
    providerValue: 'Mobile Money - Mixx by Yas (Tigo Pesa)',
    shortName: 'Yas',
    fullName: 'Mixx by Yas',
    subtitle: 'Tigo Pesa STK via Nexus StunPay',
    badgeText: 'Main USSD',
    kind: 'mobile_money',
    mobileBrand: 'tigo',
    iconSrc: '/assets/aistudio/5427b6da35542eeaf65dc2725a080e8a_372ed9cd.jpg',
    endingHint: 'Mixx by Yas',
  },
  {
    id: 'mm-halopesa',
    providerValue: 'Mobile Money - HaloPesa',
    shortName: 'HaloPesa',
    fullName: 'HaloPesa',
    subtitle: 'Halotel STK via Nexus StunPay',
    badgeText: 'Main USSD',
    kind: 'mobile_money',
    mobileBrand: 'halopesa',
    iconSrc: '/assets/aistudio/d6650631c7d3506aa66d2143adae342e_d948cabe.jpg',
    endingHint: 'HaloPesa',
  },
  {
    id: 'mm-tpesa',
    providerValue: 'Mobile Money - T-Pesa',
    shortName: 'T-Pesa',
    fullName: 'T-Pesa',
    subtitle: 'TTCL STK via Nexus StunPay',
    badgeText: 'Main USSD',
    kind: 'mobile_money',
    mobileBrand: 'tpesa',
    iconSrc: '/assets/aistudio/2dc0f8e037d25bbff982240f0eae7b09_761da670.jpg',
    endingHint: 'T-Pesa',
  },
  {
    id: 'mm-mtn',
    providerValue: 'Mobile Money - MTN MoMo',
    shortName: 'MTN MoMo',
    fullName: 'MTN MoMo',
    subtitle: 'Disconnected · Use TZ Nexus StunPay',
    badgeText: 'Disconnected',
    kind: 'mobile_money',
    mobileBrand: 'mtn',
    endingHint: 'Disconnected',
    disconnected: true,
  },
  {
    id: 'mm-orange',
    providerValue: 'Mobile Money - Orange Money',
    shortName: 'Orange',
    fullName: 'Orange Money',
    subtitle: 'Disconnected · Use TZ Nexus StunPay',
    badgeText: 'Disconnected',
    kind: 'mobile_money',
    mobileBrand: 'orange',
    endingHint: 'Disconnected',
    disconnected: true,
  },
];

export const DEFAULT_PAYMENT_METHODS: PaymentMethodOption[] = [
  {
    id: 'nexus-stanyxpro',
    providerValue: 'Nexus StunPay Wallet',
    shortName: 'Nexus StunPay',
    fullName: 'Nexus StunPay (nexus.stanyxpro.com)',
    subtitle: 'Main payment gateway · Direct USSD push',
    badgeText: 'Main Gateway',
    kind: 'wallet',
    endingHint: 'nexus.stanyxpro.com',
  },
  {
    id: 'mobile_money',
    providerValue: 'Mobile Money (M-Pesa / Airtel / Tigo)',
    shortName: 'Mobile Money',
    fullName: 'Mobile Money via Nexus StunPay',
    subtitle: '5 TZ carriers · Tap to choose',
    badgeText: '5 carriers',
    kind: 'mobile_money',
    endingHint: 'Nexus USSD',
  },
  {
    id: 'card',
    providerValue: 'Card (Visa / Mastercard)',
    shortName: 'Card',
    fullName: 'Visa / Mastercard (Stripe)',
    subtitle: 'Disconnected · Use Nexus StunPay',
    badgeText: 'Disconnected',
    kind: 'card',
    endingHint: 'Disconnected',
    disconnected: true,
  },
  {
    id: 'paypal',
    providerValue: 'PayPal Express',
    shortName: 'PayPal',
    fullName: 'PayPal Express',
    subtitle: 'Disconnected · Use Nexus StunPay',
    badgeText: 'Disconnected',
    kind: 'paypal',
    endingHint: 'Disconnected',
    disconnected: true,
  },
  {
    id: 'bank',
    providerValue: 'Bank Transfer',
    shortName: 'Bank',
    fullName: 'Bank Transfer',
    subtitle: 'Disconnected · Use Nexus StunPay',
    badgeText: 'Disconnected',
    kind: 'bank',
    endingHint: 'Disconnected',
    disconnected: true,
  },
  {
    id: 'crypto',
    providerValue: 'Crypto Vault (USDT / BTC)',
    shortName: 'Crypto',
    fullName: 'Crypto Vault',
    subtitle: 'Disconnected · Use Nexus StunPay',
    badgeText: 'Disconnected',
    kind: 'crypto',
    endingHint: 'Disconnected',
    disconnected: true,
  },
  {
    id: 'wallet',
    providerValue: 'Digital Wallet (Apple / Google Pay)',
    shortName: 'Wallet',
    fullName: 'Apple / Google Pay',
    subtitle: 'Disconnected · Use Nexus StunPay',
    badgeText: 'Disconnected',
    kind: 'wallet',
    endingHint: 'Disconnected',
    disconnected: true,
  },
];

function classifyProvider(label: string): PaymentMethodKind {
  const lower = label.toLowerCase();
  if (lower.includes('nexus') || lower.includes('stany') || lower.includes('stunpay')) {
    return 'wallet';
  }
  if (
    lower.includes('m-pesa') ||
    lower.includes('mobile') ||
    lower.includes('airtel') ||
    lower.includes('tigo') ||
    lower.includes('mixx') ||
    lower.includes('halopesa') ||
    lower.includes('t-pesa') ||
    lower.includes('mtn') ||
    lower.includes('momo') ||
    lower.includes('orange money')
  ) {
    return 'mobile_money';
  }
  if (lower.includes('paypal')) return 'paypal';
  if (lower.includes('bank') || lower.includes('wire') || lower.includes('transfer')) return 'bank';
  if (lower.includes('crypto') || lower.includes('usdt') || lower.includes('btc')) return 'crypto';
  if (lower.includes('apple') || lower.includes('google') || lower.includes('digital wallet')) return 'wallet';
  if (lower.includes('card') || lower.includes('visa') || lower.includes('master')) return 'card';
  return 'custom';
}

export function isNexusGatewayProvider(providerValue: string): boolean {
  const lower = (providerValue || '').toLowerCase();
  return lower.includes('nexus') || lower.includes('stany') || lower.includes('stunpay');
}

export function isMobileMoneyProvider(providerValue: string): boolean {
  return classifyProvider(providerValue) === 'mobile_money';
}

export function isCardProvider(providerValue: string): boolean {
  return classifyProvider(providerValue) === 'card';
}

export function findPaymentMethodOption(
  methods: PaymentMethodOption[],
  providerValue: string
): PaymentMethodOption | undefined {
  return (
    methods.find((m) => m.providerValue === providerValue) ||
    MOBILE_MONEY_METHODS.find((m) => m.providerValue === providerValue)
  );
}

export function resolvePaymentMethods(configuredProviders?: string[]): PaymentMethodOption[] {
  const result = [...DEFAULT_PAYMENT_METHODS];
  if (!configuredProviders || configuredProviders.length === 0) {
    return result;
  }

  const existingKinds = new Set(result.map((m) => m.kind));
  const existingNames = new Set(result.map((m) => m.providerValue.toLowerCase()));

  configuredProviders.forEach((raw, idx) => {
    const label = raw.trim();
    if (!label) return;
    const kind = classifyProvider(label);
    const lower = label.toLowerCase();
    if (existingNames.has(lower) || (kind !== 'custom' && existingKinds.has(kind))) {
      return;
    }
    const isNexus = isNexusGatewayProvider(label);
    result.push({
      id: `custom-${idx}`,
      providerValue: label,
      shortName: label.split(' ')[0] || label,
      fullName: label,
      subtitle: isNexus ? 'Main payment gateway' : 'Disconnected · Use Nexus StunPay',
      badgeText: isNexus ? 'Main' : 'Disconnected',
      kind,
      endingHint: isNexus ? 'Nexus' : 'Disconnected',
      disconnected: !isNexus,
    });
  });

  return result;
}

// One-time Google 1-Tap Pay preference helpers
export const GOOGLE_ONETAP_PROMPTED_KEY = 'vortex_google_onetap_prompted';
export const GOOGLE_ONETAP_ENABLED_KEY = 'vortex_google_onetap_enabled';

export function hasAnsweredGoogleOneTap(): boolean {
  try {
    return localStorage.getItem(GOOGLE_ONETAP_PROMPTED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function isGoogleOneTapEnabled(): boolean {
  try {
    return localStorage.getItem(GOOGLE_ONETAP_ENABLED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setGoogleOneTapChoice(enabled: boolean): void {
  try {
    localStorage.setItem(GOOGLE_ONETAP_PROMPTED_KEY, 'true');
    localStorage.setItem(GOOGLE_ONETAP_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors in restricted iframes
  }
}

/**
 * Automatically detect the Mobile Money provider from standard phone prefixes.
 * Supports Tanzania local/international formats (0XX / 255XX).
 */
export function detectMobileMoneyCarrierFromPhone(rawPhone: string): PaymentMethodOption | null {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 3) return null;

  let tzPrefix = '';
  if (digits.startsWith('255') && digits.length >= 5) {
    tzPrefix = digits.slice(3, 5);
  } else if (digits.startsWith('0') && digits.length >= 3) {
    tzPrefix = digits.slice(1, 3);
  } else if (/^[67]\d/.test(digits)) {
    tzPrefix = digits.slice(0, 2);
  }

  let matchedBrand: MobileMoneyBrand | null = null;
  if (tzPrefix) {
    if (['74', '75', '76'].includes(tzPrefix)) matchedBrand = 'mpesa';
    else if (['68', '69', '78'].includes(tzPrefix)) matchedBrand = 'airtel';
    else if (['65', '67', '71'].includes(tzPrefix)) matchedBrand = 'tigo';
    else if (['61', '62'].includes(tzPrefix)) matchedBrand = 'halopesa';
    else if (['73'].includes(tzPrefix)) matchedBrand = 'tpesa';
  }

  if (!matchedBrand) return null;
  return MOBILE_MONEY_METHODS.find((m) => m.mobileBrand === matchedBrand && !m.disconnected) || null;
}
