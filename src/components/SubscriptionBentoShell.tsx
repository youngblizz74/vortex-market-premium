import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  BarChart2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  Download,
  FileText,
  GraduationCap,
  Home,
  LayoutGrid,
  Loader2,
  Lock,
  MoreHorizontal,
  Plus,
  QrCode,
  ScanLine,
  Search,
  ShieldCheck,
  Smartphone,
  X,
  Zap,
} from 'lucide-react';
import {
  confirmSandboxMobileMoneyPin,
  fetchPaymentGatewaysStatus,
  GatewayInitiationError,
  initiateMobileMoneyPush,
  initiateUnifiedGatewayPayment,
  pollMobileMoneyStatus,
  type AllGatewaysStatus,
  type MobileMoneyPushResponse,
} from '../lib/api';
import {
  detectCardBrand,
  formatCardExpiry,
  formatCardNumber,
  isValidExpiry,
  passesLuhnCheck,
  stripCardDigits,
} from '../lib/cardBrand';
import {
  detectMobileMoneyCarrierFromPhone,
  findPaymentMethodOption,
  hasAnsweredGoogleOneTap,
  isCardProvider,
  isGoogleOneTapEnabled,
  isMobileMoneyProvider,
  isNexusGatewayProvider,
  MOBILE_MONEY_METHODS,
  setGoogleOneTapChoice,
  type PaymentMethodOption,
} from '../lib/paymentMethods';
import { CardBrandLogo, VirtualCardPreview } from './CardBrandVisual';
import { CardScannerModal } from './CardScannerModal';
import { OtpCodeInput } from './OtpCodeInput';
import { PaymentMethodIcon } from './PaymentMethodIcons';
import { usePaymentMethodsManager } from '../lib/paymentMethodsService';

export interface SubscriptionBentoPlanOption {
  id: string;
  label: string;
  fullLabel: string;
  priceUsd: number;
  sublabel?: string;
  barColor: string;
  barFlex: number;
}

export interface BentoVerifiedPaymentMeta {
  provider: string;
  paymentTxId?: string;
  paymentRef?: string;
  mode?: 'live' | 'sandbox';
}

export interface SubscriptionBentoShellProps {
  title: string;
  walletLabel: string;
  accountName: string;
  accountUid: string;
  contextLabel: string;
  accessPeriodText: string;
  selectedOptionId: string;
  options: SubscriptionBentoPlanOption[];
  onSelectOption: (id: string) => void;
  paymentMethods: PaymentMethodOption[];
  selectedProvider: string;
  onSelectProvider: (providerValue: string) => void;
  benefits: string[];
  extraBenefitLine?: string;
  termsText: string;
  termsAccepted: boolean;
  onToggleTermsAccepted: (accepted: boolean) => void;
  termsLinkLabel: string;
  primaryCtaLabel: string;
  onSubmit: (e: React.FormEvent, paymentMeta?: BentoVerifiedPaymentMeta) => void;
  onClose: () => void;
  disabled?: boolean;
  phase: 'form' | 'verifying' | 'confirmed' | 'error';
  errorMessage?: string;
  eligibilityErrors?: string[];
  showCountryField?: boolean;
  countryValue?: string;
  onCountryChange?: (value: string) => void;
  sandboxEnabled?: boolean;
  simulateFailure?: boolean;
  onSimulateFailureChange?: (checked: boolean) => void;
  confirmedHeading?: string;
  confirmedSubtitle?: string;
  confirmedRefLabel?: string;
  confirmedAmountUsd?: number;
  confirmedCurrency?: string;
  confirmedExpiresText?: string;
  confirmedCtaLabel?: string;
  onConfirmedAction?: () => void;
  displayCurrency: string;
  formatPrice: (usd: number) => string;
  planCurrency?: string;
  // Optional customization for Product Purchase checkout reuse
  billingTileTitle?: string;
  benefitsTileTitle?: string;
  benefitsTileSubtext?: string;
  primaryTabLabel?: string;
  benefitsTabLabel?: string;
  walletExtraBadge?: string;
  mobilePhoneHint?: string;
  onMobilePhoneChange?: (value: string) => void;
}

type BentoTab = 'main' | 'methods' | 'mobile_money' | 'benefits' | 'more';

export function SubscriptionBentoShell({
  title,
  walletLabel,
  accountName,
  accountUid,
  contextLabel,
  accessPeriodText,
  selectedOptionId,
  options,
  onSelectOption,
  paymentMethods,
  selectedProvider,
  onSelectProvider,
  benefits,
  extraBenefitLine,
  termsText,
  termsAccepted,
  onToggleTermsAccepted,
  termsLinkLabel,
  primaryCtaLabel,
  onSubmit,
  onClose,
  disabled = false,
  phase,
  errorMessage,
  eligibilityErrors = [],
  showCountryField = false,
  countryValue = '',
  onCountryChange,
  sandboxEnabled = false,
  simulateFailure = false,
  onSimulateFailureChange,
  confirmedHeading,
  confirmedSubtitle,
  confirmedRefLabel,
  confirmedExpiresText,
  confirmedCtaLabel,
  onConfirmedAction,
  planCurrency = 'USD',
  billingTileTitle = 'Duration',
  benefitsTileTitle = 'Plan Benefits',
  benefitsTileSubtext,
  primaryTabLabel = 'Pay',
  benefitsTabLabel = 'Benefits',
  walletExtraBadge,
  mobilePhoneHint = '',
  onMobilePhoneChange,
}: SubscriptionBentoShellProps) {
  const [tab, setTab] = useState<BentoTab>('main');
  const [showOneTapPrompt, setShowOneTapPrompt] = useState(false);
  const [oneTapEnabled, setOneTapEnabled] = useState<boolean>(() => isGoogleOneTapEnabled());
  const [localPhone, setLocalPhone] = useState(mobilePhoneHint ?? '');
  const [detectedCarrierName, setDetectedCarrierName] = useState<string>('');

  // Transient card input state (never persisted to storage or logged)
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [cardError, setCardError] = useState('');
  const [verifiedRefLabel, setVerifiedRefLabel] = useState('');
  const displayRefLabel = verifiedRefLabel || confirmedRefLabel || '';

  const handleCopyRef = async () => {
    if (!displayRefLabel) return;
    try {
      await navigator.clipboard.writeText(displayRefLabel);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      setCopiedRef(false);
    }
  };

  const handleDownloadReceipt = () => {
    const lines = [
      'VORTEX PREMIUM MARKET — PAYMENT RECEIPT',
      '=======================================',
      `Status: VERIFIED`,
      `Item: ${confirmedHeading || title}`,
      `Account: ${accountName}`,
      `Method: ${activeMethod?.fullName || selectedProvider}`,
      displayRefLabel ? `Reference: ${displayRefLabel}` : '',
      confirmedExpiresText ? `Access: ${confirmedExpiresText}` : '',
      `Date: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
      `Support: +255727740299 (WhatsApp)`,
      '=======================================',
    ].filter(Boolean);
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeRef = (displayRefLabel || 'receipt').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'receipt';
    a.download = `vortex-${safeRef}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // Mobile Money & unified gateway state across all payment methods
  const [mmPush, setMmPush] = useState<MobileMoneyPushResponse | null>(null);
  const [mmBusy, setMmBusy] = useState(false);
  const [mmError, setMmError] = useState('');
  const [mmPin, setMmPin] = useState('');
  const [gatewayCanFallback, setGatewayCanFallback] = useState(false);
  const [paypalEmail, setPaypalEmail] = useState('');
  const [bankRef, setBankRef] = useState('');
  const [cryptoNetwork, setCryptoNetwork] = useState<'USDT-TRC20' | 'USDT-ERC20' | 'BTC'>('USDT-TRC20');
  const pinVerifiedRef = useRef(false);
  const completedTxRef = useRef<string | null>(null);
  const onSubmitRef = useRef(onSubmit);
  onSubmitRef.current = onSubmit;
  const pollTimerRef = useRef<number | null>(null);
  const LAST_NEXUS_REF_KEY = 'vortex_last_nexus_payment_ref';
  const [livePollWarning, setLivePollWarning] = useState('');
  const [checkingLiveStatus, setCheckingLiveStatus] = useState(false);
  const [recoveryRefInput, setRecoveryRefInput] = useState<string>(() => {
    try {
      return localStorage.getItem(LAST_NEXUS_REF_KEY) || '';
    } catch {
      return '';
    }
  });
  const [showRefRecovery, setShowRefRecovery] = useState(false);

  useEffect(() => {
    if (phase === 'confirmed') {
      try {
        localStorage.removeItem(LAST_NEXUS_REF_KEY);
      } catch {
        // ignore storage errors
      }
      setRecoveryRefInput('');
    }
  }, [phase]);

  const detectedCardBrand = detectCardBrand(cardNumber);

  const handlePhoneInputChange = (rawVal: string) => {
    setLocalPhone(rawVal);
    onMobilePhoneChange?.(rawVal);
    if (mmError) setMmError('');
    const autoCarrier = detectMobileMoneyCarrierFromPhone(rawVal);
    if (autoCarrier) {
      setDetectedCarrierName(autoCarrier.fullName);
      if (autoCarrier.providerValue !== selectedProvider) {
        pinVerifiedRef.current = false;
        onSelectProvider(autoCarrier.providerValue);
      }
    } else {
      setDetectedCarrierName('');
    }
  };

  const [gatewayStatus, setGatewayStatus] = useState<AllGatewaysStatus | null>(null);

  useEffect(() => {
    let active = true;
    fetchPaymentGatewaysStatus()
      .then((res) => {
        if (active) setGatewayStatus(res);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const { isMethodDisabled, disabledSet } = usePaymentMethodsManager();

  // If current selectedProvider becomes deactivated by admin, auto-switch to first active provider
  useEffect(() => {
    if (isMethodDisabled(selectedProvider)) {
      const firstActive = paymentMethods.find(
        (m) => !isMethodDisabled(m.id) && !isMethodDisabled(m.providerValue)
      );
      if (firstActive) {
        onSelectProvider(firstActive.providerValue);
      }
    }
  }, [selectedProvider, isMethodDisabled, paymentMethods, onSelectProvider]);

  const selectedOption = options.find((o) => o.id === selectedOptionId) || options[0];
  const activeMethod =
    findPaymentMethodOption(paymentMethods, selectedProvider) || paymentMethods[0];
  const isCardActive = isCardProvider(selectedProvider);
  const isMobileMoneyActive = isMobileMoneyProvider(selectedProvider);
  const isNexusWalletActive = isNexusGatewayProvider(selectedProvider);
  const usesNexusPush = isMobileMoneyActive || isNexusWalletActive;
  const uidMask = (accountUid || '5087').replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase() || '5087';
  const initials = (accountName || 'V')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'V';

  const cycleOption = () => {
    if (options.length < 2) return;
    const idx = options.findIndex((o) => o.id === selectedOptionId);
    const next = options[(idx + 1) % options.length];
    if (next) onSelectOption(next.id);
  };

  // Intercept payment selection:
  // 1. If method is deactivated, do not allow selection
  // 2. Mobile Money -> open dedicated Mobile Money carriers view so user sees ALL carriers
  // 3. Card -> prompt ONCE to enable Google 1-Tap Pay
  const handleSelectPaymentMethod = (method: PaymentMethodOption) => {
    if (isMethodDisabled(method.id) || isMethodDisabled(method.providerValue)) {
      return;
    }

    if (method.kind === 'mobile_money' && !method.mobileBrand) {
      setTab('mobile_money');
      return;
    }

    pinVerifiedRef.current = false;
    setMmError('');
    setCardError('');
    setGatewayCanFallback(false);
    onSelectProvider(method.providerValue);
    setTab('main');

    if (method.kind === 'card' && !hasAnsweredGoogleOneTap()) {
      setShowOneTapPrompt(true);
    }
  };

  const handleOneTapDecision = (enable: boolean) => {
    setGoogleOneTapChoice(enable);
    setOneTapEnabled(enable);
    setShowOneTapPrompt(false);
  };

  const proceedAfterPinConfirmed = (meta?: {
    txId?: string;
    reference?: string;
    mode?: 'live' | 'sandbox';
  }) => {
    const txId = meta?.txId;
    if (txId && completedTxRef.current === txId) return;
    if (txId) completedTxRef.current = txId;
    stopPolling();
    const refVal = meta?.reference || mmPush?.reference || '';
    if (refVal) setVerifiedRefLabel(refVal);
    setMmPush(null);
    setMmPin('');
    setMmBusy(false);
    setMmError('');
    setLivePollWarning('');
    setCheckingLiveStatus(false);
    pinVerifiedRef.current = true;
    onSubmitRef.current({ preventDefault: () => {} } as React.FormEvent, {
      provider: selectedProvider,
      paymentTxId: txId,
      paymentRef: refVal || undefined,
      mode: meta?.mode,
    });
  };

  const handleRecoverExistingRef = () => {
    const refClean = recoveryRefInput.trim();
    if (!/^[A-Za-z0-9_-]{3,80}$/.test(refClean)) {
      setMmError('Enter a valid Nexus order reference (e.g. ORD-XXXX or SP_XXXX).');
      return;
    }
    if (!termsAccepted) {
      setMmError('Please accept the terms first.');
      return;
    }
    setMmError('');
    setVerifiedRefLabel(refClean);
    pinVerifiedRef.current = true;
    onSubmitRef.current({ preventDefault: () => {} } as React.FormEvent, {
      provider: selectedProvider || 'Nexus StunPay Wallet',
      paymentRef: refClean,
      mode: 'live',
    });
  };

  const checkLivePushStatusNow = async (txId: string, carrierName: string, isManual = false) => {
    if (isManual) {
      setCheckingLiveStatus(true);
      setLivePollWarning('');
    }
    try {
      const st = await pollMobileMoneyStatus(txId);
      if (st.status === 'succeeded') {
        proceedAfterPinConfirmed({ txId, reference: st.reference, mode: 'live' });
      } else if (st.status === 'failed' || st.status === 'expired') {
        stopPolling();
        setMmPush(null);
        setLivePollWarning('');
        setMmError(st.failureReason || `${carrierName} payment was declined or timed out.`);
      } else if (st.pollError) {
        setLivePollWarning(st.pollError);
      } else if (isManual) {
        setLivePollWarning(`Still waiting for ${carrierName} confirmation on your phone.`);
      } else {
        setLivePollWarning('');
      }
    } catch (err) {
      setLivePollWarning(
        err instanceof Error ? err.message : 'Unable to reach server to check payment status.'
      );
    } finally {
      if (isManual) setCheckingLiveStatus(false);
    }
  };

  const handleCancelMmPush = async () => {
    stopPolling();
    if (mmPush && mmPush.mode === 'sandbox') {
      try {
        await confirmSandboxMobileMoneyPin({ txId: mmPush.txId, action: 'cancel' });
      } catch {
        // Ignore cancel errors
      }
    }
    setMmPush(null);
    setMmPin('');
    setMmBusy(false);
    setMmError('Mobile money payment cancelled.');
  };

  const handleSandboxPinConfirm = async () => {
    if (!mmPush) return;
    if (!/^\d{4}$/.test(mmPin)) {
      setMmError('Enter your 4-digit mobile money PIN.');
      return;
    }
    setMmBusy(true);
    setMmError('');
    try {
      const res = await confirmSandboxMobileMoneyPin({
        txId: mmPush.txId,
        action: 'confirm',
        pin: mmPin,
      });
      if (res.status === 'succeeded') {
        proceedAfterPinConfirmed({
          txId: mmPush.txId,
          reference: res.reference || mmPush.reference,
          mode: 'sandbox',
        });
      } else {
        setMmError(res.failureReason || 'PIN confirmation failed.');
        setMmBusy(false);
      }
    } catch (err) {
      setMmError(err instanceof Error ? err.message : 'PIN confirmation failed.');
      setMmBusy(false);
    }
  };

  const executePaymentSubmit = async (forceSandbox: boolean) => {
    if (disabled || phase === 'verifying' || mmBusy) return;

    if (isMethodDisabled(selectedProvider)) {
      setMmError('This payment method is currently deactivated. Please select an active payment method.');
      setGatewayCanFallback(false);
      return;
    }

    if (!termsAccepted) {
      setMmError('Please accept the terms first.');
      setGatewayCanFallback(false);
      return;
    }
    if (eligibilityErrors.length > 0) {
      setMmError(eligibilityErrors[0]);
      setGatewayCanFallback(false);
      return;
    }

    const isFreeOrder = (selectedOption?.priceUsd ?? 0) <= 0;

    // 1. Nexus StunPay & Mobile Money (M-Pesa, Airtel, Yas, HaloPesa, T-Pesa via nexus.stanyxpro.com)
    if (usesNexusPush && !isFreeOrder && !pinVerifiedRef.current) {
      const digits = localPhone.replace(/\D/g, '');
      if (digits.length < 9) {
        setMmError(`Enter your Tanzania mobile money number for ${activeMethod?.shortName || 'Nexus StunPay'} first.`);
        setGatewayCanFallback(false);
        return;
      }

      setMmBusy(true);
      setMmError('');
      setLivePollWarning('');
      setGatewayCanFallback(false);
      completedTxRef.current = null;
      try {
        const push = await initiateMobileMoneyPush({
          provider: selectedProvider,
          phoneNumber: localPhone,
          itemTitle: title,
          amountUsd: selectedOption?.priceUsd || 0,
          currency: planCurrency,
          forceSandbox,
        });
        setMmPush(push);
        setMmBusy(false);
        setMmPin('');

        if (push.mode === 'live') {
          if (push.reference) {
            setRecoveryRefInput(push.reference);
            setVerifiedRefLabel(push.reference);
            try {
              localStorage.setItem(LAST_NEXUS_REF_KEY, push.reference);
            } catch {
              // ignore storage errors
            }
          }
          stopPolling();
          pollTimerRef.current = window.setInterval(() => {
            void checkLivePushStatusNow(push.txId, push.carrierName, false);
          }, 2500);
        }
      } catch (err) {
        setMmBusy(false);
        setMmError(err instanceof Error ? err.message : 'Could not send PIN prompt to your phone.');
        setGatewayCanFallback(err instanceof GatewayInitiationError && err.canUseSandboxFallback);
      }
      return;
    }

    // 2. Cards (Visa / Mastercard / Amex / Discover / UnionPay / JCB / Verve)
    if (isCardActive) {
      const digits = stripCardDigits(cardNumber);
      if (!passesLuhnCheck(digits)) {
        setCardError('Enter a valid card number or tap Scan.');
        setGatewayCanFallback(false);
        return;
      }
      if (!isValidExpiry(cardExpiry)) {
        setCardError('Enter a valid expiry date (MM/YY).');
        setGatewayCanFallback(false);
        return;
      }
      if (cardCvv.replace(/\D/g, '').length < detectedCardBrand.cvvLength) {
        setCardError(`Enter your ${detectedCardBrand.cvvLength}-digit CVV code.`);
        setGatewayCanFallback(false);
        return;
      }
      setCardError('');
    }

    // 3. PayPal / Bank / Crypto validation before server initiation (disconnected for live checkouts)
    const methodKind = activeMethod?.kind || (isCardActive ? 'card' : 'custom');
    if (methodKind === 'paypal' && paypalEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(paypalEmail.trim())) {
      setMmError('Enter a valid PayPal email address.');
      setGatewayCanFallback(false);
      return;
    }

    if (!usesNexusPush) {
      const gatewayKind: 'card' | 'paypal' | 'bank' | 'crypto' | 'wallet' | 'custom' =
        methodKind === 'mobile_money' ? 'custom' : methodKind;
      setMmBusy(true);
      setMmError('');
      setGatewayCanFallback(false);
      try {
        await initiateUnifiedGatewayPayment({
          methodKind: gatewayKind,
          provider: selectedProvider,
          itemTitle: title,
          amountUsd: selectedOption?.priceUsd || 0,
          currency: planCurrency,
          accountHint:
            gatewayKind === 'paypal'
              ? paypalEmail.trim()
              : gatewayKind === 'bank'
                ? bankRef.trim()
                : gatewayKind === 'crypto'
                  ? cryptoNetwork
                  : undefined,
          forceSandbox,
        });
        setMmBusy(false);
      } catch (err) {
        setMmBusy(false);
        setMmError(err instanceof Error ? err.message : 'Payment gateway authentication failed.');
        setGatewayCanFallback(err instanceof GatewayInitiationError && err.canUseSandboxFallback);
        return;
      }
    }

    onSubmit({ preventDefault: () => {} } as React.FormEvent);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executePaymentSubmit(false);
  };

  const inlineNotice =
    cardError ||
    mmError ||
    (phase === 'error' && errorMessage
      ? errorMessage
      : eligibilityErrors.length > 0
        ? eligibilityErrors[0]
        : '');

  return (
    <div
      className="backdrop-enter fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex items-center justify-center sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`${title} payment`}
    >
      <form
        onSubmit={handleFormSubmit}
        className="modal-enter relative w-full h-[100dvh] max-h-[100dvh] sm:h-[min(780px,95dvh)] sm:max-w-[440px] lg:h-[min(620px,90dvh)] lg:max-w-[860px] bg-[#050506] text-[#F5F5F5] sm:rounded-[32px] sm:border sm:border-white/[0.1] shadow-[0_32px_90px_rgba(0,0,0,0.88)] px-3.5 pt-3 pb-2 sm:px-5 sm:pt-4 sm:pb-3 flex flex-col justify-between gap-2.5 overflow-hidden"
      >
        {/* Top Header Row — avatar + sleek bar + Terms & Close icons */}
        <div className="shrink-0 flex items-center gap-2.5 h-10">
          <div
            className="w-9 h-9 rounded-full bg-[linear-gradient(145deg,#2d2d2d,#161616)] border border-white/12 flex items-center justify-center text-xs font-semibold text-white shrink-0"
            aria-hidden="true"
          >
            {initials}
          </div>

          <button
            type="button"
            onClick={() => setTab(tab === 'methods' ? 'main' : 'methods')}
            className="flex-1 min-w-0 h-9 px-3.5 rounded-full bg-[#161616] border border-white/[0.06] flex items-center gap-2 text-left hover:bg-[#1D1D1D] transition-colors"
          >
            <Search className="w-3.5 h-3.5 text-[#7A7A7A] shrink-0" />
            <span className="text-xs text-[#A3A3A3] truncate">
              {title} · {contextLabel}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTab(tab === 'more' ? 'main' : 'more')}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0 ${
              tab === 'more' ? 'bg-white text-black' : 'bg-[#161616] text-[#E5E5E5] hover:bg-[#222222]'
            }`}
            aria-label="Terms and options"
          >
            <FileText className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            disabled={phase === 'verifying'}
            className="w-9 h-9 rounded-full bg-[#161616] text-[#E5E5E5] hover:bg-[#242424] flex items-center justify-center transition-colors disabled:opacity-40 shrink-0"
            aria-label="Close checkout"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Center Non-Scrolling Body Area */}
        <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden relative">
          {/* Card Scanner Camera Modal Overlay */}
          {showScanner && (
            <CardScannerModal
              onDetected={(formatted) => {
                setCardNumber(formatted);
                setCardError('');
                setShowScanner(false);
              }}
              onClose={() => setShowScanner(false)}
            />
          )}

          {/* One-Time Google 1-Tap Pay Prompt (shown once when user chooses Card) */}
          {showOneTapPrompt && (
            <div
              className="backdrop-enter absolute inset-0 z-30 bg-black/82 backdrop-blur-sm rounded-[24px] flex items-center justify-center p-4"
              role="alertdialog"
              aria-modal="true"
              aria-label="Enable Google 1-Tap Pay"
            >
              <div className="modal-enter w-full max-w-xs rounded-[24px] bg-[#141414] border border-white/[0.12] p-5 space-y-4 text-center shadow-2xl">
                <div className="w-11 h-11 rounded-2xl bg-white text-black flex items-center justify-center mx-auto font-bold text-lg">
                  <Zap className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-semibold text-white">Enable Google 1-Tap Pay?</h3>
                  <p className="text-xs text-[#9CA3AF] leading-relaxed">
                    Speed up future card checkouts on this device with one tap. You can turn this off anytime under More.
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => handleOneTapDecision(true)}
                    className="w-full h-10 rounded-full bg-white text-black hover:bg-neutral-200 text-xs font-semibold transition-colors"
                  >
                    Enable Google 1-Tap Pay
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOneTapDecision(false)}
                    className="w-full h-9 rounded-full bg-[#222225] text-[#D4D4D8] hover:bg-[#2E2E32] text-xs font-medium transition-colors"
                  >
                    Not now
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Provider Mobile Money PIN Confirmation Overlay */}
          {mmPush && (
            <div
              className="backdrop-enter absolute inset-0 z-40 bg-black/92 backdrop-blur-md rounded-[24px] flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-label={`${mmPush.carrierName} PIN confirmation`}
            >
              <div className="modal-enter w-full max-w-xs rounded-[26px] bg-[#141416] border border-white/[0.12] p-5 space-y-4 text-center shadow-2xl">
                <div className="flex flex-col items-center gap-2.5">
                  <PaymentMethodIcon
                    kind="mobile_money"
                    mobileBrand={activeMethod?.mobileBrand}
                    iconSrc={activeMethod?.iconSrc}
                    iconCircle={activeMethod?.iconCircle}
                    iconScale={activeMethod?.iconScale}
                    size="md"
                  />
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-center gap-1.5">
                      <h3 className="text-base font-semibold text-white">{mmPush.carrierName}</h3>
                      {mmPush.mode === 'sandbox' && (
                        <span className="text-[10px] font-medium text-[#FBBF24]">Sandbox</span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono-nums text-[#8E8E93]">{mmPush.maskedPhone}</p>
                  </div>
                </div>

                {mmPush.mode === 'live' ? (
                  <div className="rounded-[18px] bg-black/55 border border-white/[0.07] p-4 space-y-3">
                    <div className="flex items-center justify-center gap-2 text-white">
                      <Smartphone className="w-4 h-4 text-[#4ADE80]" />
                      <span className="text-xs font-medium">Check your phone</span>
                    </div>
                    {typeof mmPush.amountTzs === 'number' && mmPush.amountTzs > 0 && (
                      <div className="text-center text-sm font-semibold font-mono-nums text-[#4ADE80]">
                        TZS {mmPush.amountTzs.toLocaleString()}
                      </div>
                    )}
                    <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
                      Enter your {mmPush.carrierName} PIN on the USSD pop-up sent to{' '}
                      <span className="text-white font-mono-nums">{mmPush.maskedPhone}</span> to confirm payment for{' '}
                      <span className="text-white font-medium">{title}</span>.
                    </p>
                    <div className="flex items-center justify-center gap-2 text-[11px] text-[#4ADE80]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Waiting for {mmPush.carrierName} confirmation…</span>
                    </div>
                    {livePollWarning && (
                      <p className="text-[11px] text-amber-300 leading-snug break-words">
                        {livePollWarning}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={checkingLiveStatus}
                      onClick={() => void checkLivePushStatusNow(mmPush.txId, mmPush.carrierName, true)}
                      className="w-full h-9 rounded-full bg-[#10B981]/20 hover:bg-[#10B981]/30 border border-[#10B981]/40 text-[#4ADE80] text-[11px] font-semibold transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                    >
                      {checkingLiveStatus && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{checkingLiveStatus ? 'Checking…' : "I've Paid · Check Status"}</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-[#9CA3AF] leading-relaxed">
                      Confirm payment for <span className="text-white font-medium">{title}</span> with your 4-digit{' '}
                      {mmPush.carrierName} PIN.
                    </p>
                    <div className="py-1">
                      <OtpCodeInput
                        length={4}
                        masked
                        value={mmPin}
                        onChange={(next) => {
                          setMmPin(next.replace(/\D/g, '').slice(0, 4));
                          if (mmError) setMmError('');
                        }}
                        disabled={mmBusy}
                        error={Boolean(mmError)}
                      />
                    </div>
                    {mmError && (
                      <p className="text-[11px] text-red-400">{mmError}</p>
                    )}
                    <button
                      type="button"
                      disabled={mmBusy || mmPin.length !== 4}
                      onClick={handleSandboxPinConfirm}
                      className="w-full h-10 rounded-full bg-white text-black hover:bg-neutral-200 disabled:opacity-45 text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                    >
                      {mmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Confirm with {mmPush.carrierName}
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between text-[10px] font-mono-nums text-[#7E8696] px-1">
                  <span>Ref: {mmPush.reference}</span>
                  <button
                    type="button"
                    onClick={handleCancelMmPush}
                    className="font-sans text-[#A3A3A3] hover:text-white underline"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {phase === 'verifying' ? (
            <div className="flex-1 min-h-0 rounded-[24px] bg-[#141414] border border-white/[0.07] p-6 flex flex-col items-center justify-center text-center gap-4">
              <Loader2 className="w-8 h-8 animate-spin text-white" />
              <div className="space-y-1">
                <p className="text-base font-semibold text-white">Verifying Payment</p>
                <p className="text-xs text-[#8E8E93] max-w-xs">
                  Confirming via {activeMethod?.fullName || selectedProvider}. Do not close this screen.
                </p>
              </div>
            </div>
          ) : phase === 'confirmed' ? (
            <div className="flex-1 min-h-0 rounded-[24px] bg-[linear-gradient(145deg,#222222_0%,#121212_55%,#090909_100%)] border border-white/[0.09] p-6 flex flex-col items-center justify-center text-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center text-[#4ADE80]">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-[#4ADE80]">Payment Verified</p>
                <h2 className="text-2xl font-semibold text-white">{confirmedHeading || title}</h2>
                <p className="text-xs text-[#9CA3AF] max-w-xs">{confirmedSubtitle}</p>
              </div>
              <dl className="w-full max-w-xs rounded-[18px] bg-black/55 border border-white/[0.07] p-3.5 space-y-2 text-xs text-left">
                {displayRefLabel && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#8E8E93] shrink-0">Reference</dt>
                    <dd className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono-nums text-white truncate">{displayRefLabel}</span>
                      <button
                        type="button"
                        onClick={handleCopyRef}
                        className="p-1 rounded-md bg-white/[0.07] hover:bg-white/[0.15] text-[#D4D4D8] hover:text-white shrink-0 transition-colors"
                        title="Copy reference"
                        aria-label="Copy reference"
                      >
                        {copiedRef ? (
                          <Check className="w-3 h-3 text-[#4ADE80]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt className="text-[#8E8E93]">Method</dt>
                  <dd className="text-white truncate">{activeMethod?.fullName || selectedProvider}</dd>
                </div>
                {confirmedExpiresText && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#8E8E93]">Access</dt>
                    <dd className="font-mono-nums text-white">{confirmedExpiresText}</dd>
                  </div>
                )}
              </dl>
              <div className="w-full max-w-xs space-y-2">
                <button
                  type="button"
                  onClick={onConfirmedAction || onClose}
                  className="w-full h-11 rounded-full bg-[#10B981] hover:bg-[#34D399] text-[#052E1C] text-xs font-bold transition-colors"
                >
                  {confirmedCtaLabel || 'Continue'}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadReceipt}
                    className="h-9 rounded-full bg-[#1C1C20] hover:bg-[#27272C] border border-white/10 text-[#E5E5E5] text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-[#D4D4D8]" />
                    <span>Receipt</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyRef}
                    disabled={!displayRefLabel}
                    className="h-9 rounded-full bg-[#1C1C20] hover:bg-[#27272C] border border-white/10 text-[#E5E5E5] text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    {copiedRef ? (
                      <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#D4D4D8]" />
                    )}
                    <span>{copiedRef ? 'Copied!' : 'Copy Ref'}</span>
                  </button>
                </div>
                <a
                  href={`https://wa.me/255727740299?text=${encodeURIComponent(
                    `Vortex Payment Confirmed\nItem: ${confirmedHeading || title}\nMethod: ${activeMethod?.fullName || selectedProvider}${displayRefLabel ? `\nRef: ${displayRefLabel}` : ''}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-9 rounded-full bg-[#1C1C20] hover:bg-[#27272C] border border-white/10 text-[#E5E5E5] text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Smartphone className="w-3.5 h-3.5 text-[#4ADE80]" />
                  <span>Send WhatsApp Receipt (+255727740299)</span>
                </a>
              </div>
            </div>
          ) : tab === 'mobile_money' ? (
            /* ALL Mobile Money Carriers View — fits strictly without scrolling */
            <div className="flex-1 min-h-0 flex flex-col justify-between gap-2.5 overflow-hidden">
              <div className="shrink-0 flex items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setTab('methods')}
                    className="w-8 h-8 rounded-full bg-[#1C1C1E] text-white flex items-center justify-center hover:bg-[#2A2A2D] shrink-0"
                    aria-label="Back to payment methods"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-white truncate">Mobile Money</h2>
                    <p className="text-[11px] text-[#8E8E93] truncate">
                      Choose your mobile money carrier
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-mono-nums text-[#8E8E93] shrink-0">
                  {MOBILE_MONEY_METHODS.length} carriers
                </span>
              </div>

              <div className="flex-1 min-h-0 grid grid-cols-2 lg:grid-cols-4 gap-2 content-stretch">
                {MOBILE_MONEY_METHODS.map((carrier) => {
                  const isDisconnected = Boolean(carrier.disconnected);
                  const isCarrierDisabled = isDisconnected || disabledSet.has(carrier.id) || isMethodDisabled(carrier.id);
                  const active = carrier.providerValue === selectedProvider;
                  return (
                    <button
                      key={carrier.id}
                      type="button"
                      disabled={isCarrierDisabled}
                      onClick={() => {
                        if (!isCarrierDisabled) handleSelectPaymentMethod(carrier);
                      }}
                      className={`rounded-[18px] p-3 border text-left flex flex-col justify-between transition-all min-h-0 ${
                        isCarrierDisabled
                          ? 'opacity-40 grayscale cursor-not-allowed bg-[#101012] border-white/[0.04] text-[#71717A]'
                          : active
                            ? 'bg-[#202024] border-white/45 text-white active:scale-[0.98]'
                            : 'bg-[#141414] border-white/[0.06] text-[#E5E5E5] hover:bg-[#1A1A1E] active:scale-[0.98]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <PaymentMethodIcon
                          kind="mobile_money"
                          mobileBrand={carrier.mobileBrand}
                          iconSrc={carrier.iconSrc}
                          iconCircle={carrier.iconCircle}
                          iconScale={carrier.iconScale}
                          size="md"
                        />
                        {isDisconnected ? (
                          <span className="px-1.5 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700/60 text-[9px] font-bold uppercase tracking-wider">
                            Disconnected
                          </span>
                        ) : isCarrierDisabled ? (
                          <span className="px-1.5 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700/60 text-[9px] font-bold uppercase tracking-wider">
                            Deactive
                          </span>
                        ) : active ? (
                          <span className="w-5 h-5 rounded-full bg-white text-black inline-flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3" />
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#8E8E93] truncate">{carrier.badgeText}</span>
                        )}
                      </div>
                      <div className="min-w-0 pt-1">
                        <p className="text-xs font-semibold text-white truncate">{carrier.fullName}</p>
                        <p className="text-[10px] text-[#8E8E93] truncate">
                          {isDisconnected ? 'Disconnected' : isCarrierDisabled ? 'Deactivated' : carrier.subtitle}
                        </p>
                      </div>
                    </button>
                  );
                })}
                {/* Phone input tile filling the 8th slot cleanly with auto provider detection */}
                <div className="rounded-[18px] p-3 bg-[#101012] border border-white/[0.08] flex flex-col justify-between min-h-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-medium text-[#8E8E93]">Phone Number</span>
                    {detectedCarrierName && (
                      <span className="text-[9px] font-semibold text-[#4ADE80] truncate">
                        {detectedCarrierName}
                      </span>
                    )}
                  </div>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={localPhone}
                    onChange={(e) => handlePhoneInputChange(e.target.value)}
                    placeholder="07XX XXX XXX"
                    className="w-full h-8 px-2.5 rounded-[10px] bg-black/70 border border-white/10 text-[11px] font-mono-nums text-white placeholder:text-[#555] outline-none focus:border-[#10B981]/60"
                  />
                </div>
              </div>
            </div>
          ) : tab === 'methods' ? (
            /* Full Payment Methods Picker View — fits without scrolling */
            <div className="flex-1 min-h-0 flex flex-col justify-between gap-2.5 overflow-hidden">
              <div className="shrink-0 flex items-center justify-between px-1">
                <div>
                  <h2 className="text-base font-semibold text-white">Payment Methods</h2>
                  <p className="text-[11px] text-[#8E8E93]">
                    Choose your payment provider
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('main')}
                  className="px-3 py-1.5 rounded-full bg-[#1C1C1E] text-xs text-white font-medium hover:bg-[#2A2A2D]"
                >
                  Done
                </button>
              </div>

              <div className="flex-1 min-h-0 grid grid-cols-2 lg:grid-cols-3 gap-2 content-stretch">
                {paymentMethods.slice(0, 6).map((method) => {
                  const isMobileRow = method.kind === 'mobile_money' && !method.mobileBrand;
                  const active = isMobileRow
                    ? isMobileMoneyActive
                    : method.providerValue === selectedProvider;
                  const isDisconnected = Boolean(method.disconnected);
                  const isMethodDeactivated =
                    isDisconnected || isMethodDisabled(method.id) || isMethodDisabled(method.providerValue);
                  return (
                    <button
                      key={method.id}
                      type="button"
                      disabled={isMethodDeactivated}
                      onClick={() => {
                        if (!isMethodDeactivated) handleSelectPaymentMethod(method);
                      }}
                      className={`rounded-[20px] p-3 border text-left flex flex-col justify-between transition-all min-h-0 ${
                        isMethodDeactivated
                          ? 'opacity-40 grayscale cursor-not-allowed bg-[#121214] border-white/[0.04] text-[#71717A]'
                          : active
                            ? 'bg-[#1F1F22] border-white/40 text-white active:scale-[0.98]'
                            : 'bg-[#141414] border-white/[0.06] text-[#E5E5E5] hover:bg-[#1A1A1D] active:scale-[0.98]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <PaymentMethodIcon
                          kind={method.kind}
                          mobileBrand={isMobileRow && active ? activeMethod?.mobileBrand : method.mobileBrand}
                          size="md"
                        />
                        <span className="text-[11px] font-medium text-[#8E8E93] flex items-center gap-1 shrink-0">
                          {isDisconnected ? (
                            <span className="px-1.5 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700/60 text-[9px] font-bold uppercase tracking-wider">
                              Disconnected
                            </span>
                          ) : isMethodDeactivated ? (
                            <span className="px-1.5 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700/60 text-[9px] font-bold uppercase tracking-wider">
                              Deactive
                            </span>
                          ) : isMobileRow ? (
                            <span className="inline-flex items-center gap-0.5 text-white/80">
                              <span>{MOBILE_MONEY_METHODS.filter((c) => !c.disconnected && !disabledSet.has(c.id)).length}</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          ) : active ? (
                            <span className="w-5 h-5 rounded-full bg-white text-black inline-flex items-center justify-center">
                              <Check className="w-3 h-3" />
                            </span>
                          ) : (
                            method.badgeText
                          )}
                        </span>
                      </div>
                      <div className="min-w-0 pt-1">
                        <p className="text-sm font-semibold text-white truncate">
                          {isMobileRow && isMobileMoneyActive && activeMethod?.mobileBrand
                            ? `Mobile · ${activeMethod.shortName}`
                            : method.fullName}
                        </p>
                        <p className="text-[11px] text-[#8E8E93] truncate">
                          {isDisconnected ? (
                            <span className="text-zinc-500">Disconnected · Use Nexus StunPay</span>
                          ) : isMethodDeactivated ? (
                            <span className="text-zinc-500">Deactivated by administrator</span>
                          ) : (isNexusGatewayProvider(method.providerValue) || method.kind === 'mobile_money') &&
                            gatewayStatus?.gateways?.nexus?.live ? (
                            'Nexus StunPay Live'
                          ) : (
                            method.subtitle
                          )}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {paymentMethods.length > 6 && (
                <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {paymentMethods.slice(6).map((method) => {
                    const isExtraDisabled = isMethodDisabled(method.id) || isMethodDisabled(method.providerValue);
                    return (
                      <button
                        key={method.id}
                        type="button"
                        disabled={isExtraDisabled}
                        onClick={() => {
                          if (!isExtraDisabled) handleSelectPaymentMethod(method);
                        }}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-medium border whitespace-nowrap shrink-0 ${
                          isExtraDisabled
                            ? 'opacity-40 grayscale cursor-not-allowed bg-zinc-900 border-zinc-800 text-zinc-500'
                            : method.providerValue === selectedProvider
                              ? 'bg-white text-black border-white'
                              : 'bg-[#141414] text-[#D4D4D8] border-white/10 hover:bg-[#1A1A1E]'
                        }`}
                      >
                        {method.shortName}
                        {isExtraDisabled && (
                          <span className="ml-1 text-[9px] uppercase font-bold text-zinc-500">
                            (Deactive)
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : tab === 'benefits' ? (
            /* Compact Benefits / Included Items View */
            <div className="flex-1 min-h-0 rounded-[24px] bg-[#141414] border border-white/[0.06] p-4 flex flex-col justify-between gap-3 overflow-hidden">
              <div className="flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-white truncate">{benefitsTileTitle}</h2>
                  <p className="text-[11px] text-[#8E8E93] truncate">
                    {selectedOption?.fullLabel} · {accessPeriodText}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('main')}
                  className="px-3 py-1.5 rounded-full bg-[#242426] text-xs text-white font-medium shrink-0"
                >
                  Back
                </button>
              </div>
              <ul className="flex-1 min-h-0 flex flex-col justify-center gap-2 overflow-hidden">
                {benefits.slice(0, 6).map((b, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 px-3 py-2 rounded-[14px] bg-black/45 border border-white/[0.05] text-xs text-[#E5E5E5]"
                  >
                    <Check className="w-3.5 h-3.5 text-[#4ADE80] shrink-0 mt-0.5" />
                    <span className="leading-snug line-clamp-2">{b}</span>
                  </li>
                ))}
                {extraBenefitLine && (
                  <li className="flex items-start gap-2.5 px-3 py-2 rounded-[14px] bg-white/[0.06] border border-white/10 text-xs text-white">
                    <ShieldCheck className="w-3.5 h-3.5 text-white shrink-0 mt-0.5" />
                    <span className="leading-snug line-clamp-2">{extraBenefitLine}</span>
                  </li>
                )}
              </ul>
              <button
                type="button"
                onClick={() => setTab('main')}
                className="shrink-0 w-full h-10 rounded-full bg-white text-black text-xs font-semibold hover:bg-neutral-200 transition-colors"
              >
                Return to Checkout
              </button>
            </div>
          ) : tab === 'more' ? (
            /* Terms, Google 1-Tap Pay Toggle, Country & Sandbox Options View */
            <div className="flex-1 min-h-0 rounded-[24px] bg-[#141414] border border-white/[0.06] p-4 flex flex-col justify-between gap-2.5 overflow-hidden">
              <div className="flex items-center justify-between gap-2 shrink-0">
                <h2 className="text-base font-semibold text-white">Terms & Options</h2>
                <button
                  type="button"
                  onClick={() => setTab('main')}
                  className="px-3 py-1.5 rounded-full bg-[#242426] text-xs text-white font-medium"
                >
                  Back
                </button>
              </div>

              <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
                {/* Google 1-Tap Pay Preference Toggle */}
                <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-black/55 border border-white/[0.07]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Zap className="w-3.5 h-3.5 text-white shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white truncate">Google 1-Tap Pay</p>
                      <p className="text-[10px] text-[#8E8E93] truncate">Fast card checkout on this device</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOneTapDecision(!oneTapEnabled)}
                    className={`px-3 py-1 rounded-full text-[10px] font-semibold transition-colors shrink-0 ${
                      oneTapEnabled
                        ? 'bg-white text-black'
                        : 'bg-[#262629] text-[#A3A3A3] hover:text-white'
                    }`}
                  >
                    {oneTapEnabled ? 'On' : 'Off'}
                  </button>
                </div>

                {showCountryField && onCountryChange && (
                  <label className="shrink-0 block text-[11px] text-[#9CA3AF]">
                    Country / Region Code
                    <input
                      type="text"
                      maxLength={12}
                      value={countryValue ?? ''}
                      onChange={(e) => onCountryChange(e.target.value)}
                      placeholder="US"
                      className="mt-1 w-full h-9 px-3 rounded-[12px] bg-black/60 border border-white/10 text-xs text-white outline-none focus:border-white/30"
                    />
                  </label>
                )}

                <div className="flex-1 min-h-0 rounded-[14px] bg-black/50 border border-white/[0.06] p-3 text-[11px] text-[#A3A3A3] leading-relaxed overflow-y-auto whitespace-pre-line">
                  {termsText}
                </div>

                {sandboxEnabled && onSimulateFailureChange && (
                  <label className="shrink-0 flex items-center gap-2 text-[11px] text-[#9CA3AF] cursor-pointer px-1">
                    <input
                      type="checkbox"
                      checked={Boolean(simulateFailure)}
                      onChange={(e) => onSimulateFailureChange(e.target.checked)}
                      className="accent-white"
                    />
                    <span>Simulate payment decline (tests locked state)</span>
                  </label>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  onToggleTermsAccepted(true);
                  setTab('main');
                }}
                className="shrink-0 w-full h-10 rounded-full bg-white text-black text-xs font-semibold hover:bg-neutral-200 transition-colors"
              >
                Agree & Return
              </button>
            </div>
          ) : (
            /* MAIN BENTO VIEW — Professional Dark OLED, Zero Scroll */
            <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 gap-3 overflow-hidden">
              {/* Left Column (7/12 on Desktop): Virtual Card / Pay Summary + Clean Input Form */}
              <div className="contents lg:flex lg:flex-col lg:col-span-7 lg:gap-3 lg:min-h-0">
                {/* 1. Dynamic Virtual Card Preview (Card) OR Sleek Pay Card (Mobile Money / Other) */}
                {isCardActive ? (
                  <VirtualCardPreview
                    cardNumber={cardNumber}
                    cardExpiry={cardExpiry}
                    cardholderName={accountName}
                    headerLabel={walletLabel}
                    headerBadge={walletExtraBadge}
                    oneTapEnabled={oneTapEnabled}
                    flipped={isCardFlipped}
                    cvvEnteredCount={cardCvv.replace(/\D/g, '').length}
                    cvvMaxLength={detectedCardBrand.cvvLength}
                    onChangeMethod={() => setTab('methods')}
                  />
                ) : (
                  <section className="order-1 lg:order-none flex-[1.35] lg:flex-[1.5] min-h-0 rounded-[24px] p-4 sm:p-5 bg-[linear-gradient(140deg,#232327_0%,#131316_52%,#0A0A0C_100%)] border border-white/[0.1] flex flex-col justify-between relative overflow-hidden">
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full blur-3xl ${
                        isMobileMoneyActive ? 'bg-[#10B981]/18' : 'bg-white/[0.06]'
                      }`}
                    />
                    <div className="relative flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-medium text-white/90 truncate">{walletLabel}</span>
                        {walletExtraBadge && (
                          <span className="text-[10px] font-semibold text-[#4ADE80] shrink-0">
                            {walletExtraBadge}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={options.length > 1 ? cycleOption : () => setTab('methods')}
                        title={options.length > 1 ? 'Switch option' : 'Change payment method'}
                        className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white flex items-center justify-center transition-colors shrink-0"
                        aria-label={options.length > 1 ? 'Switch option' : 'Change payment method'}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="relative flex items-center justify-between gap-3 pt-1">
                      <div className="min-w-0 space-y-1">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#4ADE80]">
                          {usesNexusPush
                            ? detectedCarrierName
                              ? `Nexus StunPay · ${detectedCarrierName}`
                              : 'Nexus StunPay Gateway'
                            : 'Pay Now'}
                        </p>
                        <p className="text-xl sm:text-2xl font-bold leading-tight tracking-tight text-white truncate">
                          {selectedOption?.fullLabel || title}
                        </p>
                        <p className="text-xs text-[#9CA3AF] truncate">
                          {usesNexusPush
                            ? `Direct USSD push via nexus.stanyxpro.com`
                            : `Pay with ${activeMethod?.fullName || 'Payment Provider'}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab(isMobileMoneyActive ? 'mobile_money' : 'methods')}
                        className="shrink-0 hover:scale-105 transition-transform"
                        aria-label={`Change payment method (${activeMethod?.fullName})`}
                      >
                        <PaymentMethodIcon
                          kind={activeMethod?.kind || 'card'}
                          mobileBrand={activeMethod?.mobileBrand}
                          iconSrc={activeMethod?.iconSrc}
                          iconCircle={activeMethod?.iconCircle}
                          iconScale={activeMethod?.iconScale}
                          size="card"
                        />
                      </button>
                    </div>

                    <div className="relative flex items-center justify-between gap-2 text-[11px] text-[#8E8E93] pt-1">
                      <span className="truncate font-mono-nums">Ref · #{uidMask}</span>
                      <span className="truncate font-medium text-white/80">
                        {activeMethod?.shortName || 'Select Method'}
                      </span>
                    </div>
                  </section>
                )}

                {/* 4. Clean Executive Payment Input & Pay Action Card */}
                <section className="order-4 lg:order-none flex-[1.35] lg:flex-[1.2] min-h-0 rounded-[24px] p-4 bg-[#121214] border border-white/[0.08] flex flex-col justify-between gap-2 overflow-hidden">
                  {isCardActive ? (
                    <div className="space-y-2">
                      {/* Card Number Row with Live Brand Badge + Scan Button */}
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-black/70 border border-white/[0.12] focus-within:border-white/40 flex items-center gap-2 transition-colors">
                          <CardBrandLogo brandId={detectedCardBrand.id} size="sm" />
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="cc-number"
                            value={cardNumber}
                            onChange={(e) => {
                              setCardNumber(formatCardNumber(e.target.value));
                              if (cardError) setCardError('');
                            }}
                            placeholder="Card number"
                            aria-label="Card number"
                            className="flex-1 min-w-0 bg-transparent text-xs font-mono-nums text-white placeholder:text-[#666] outline-none"
                          />
                          {stripCardDigits(cardNumber).length >= 13 && (
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                passesLuhnCheck(cardNumber) ? 'bg-[#4ADE80]' : 'bg-[#FBBF24]'
                              }`}
                            />
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowScanner(true)}
                          className="h-9 px-3 rounded-xl bg-[#1E1E22] hover:bg-[#2A2A30] border border-white/[0.1] text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0 transition-colors active:scale-[0.98]"
                          aria-label="Scan payment card"
                        >
                          <ScanLine className="w-3.5 h-3.5 text-[#4ADE80]" />
                          <span>Scan</span>
                        </button>
                      </div>

                      {/* Expiry + CVV Compact Row */}
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="cc-exp"
                          maxLength={5}
                          value={cardExpiry}
                          onChange={(e) => {
                            setCardExpiry(formatCardExpiry(e.target.value));
                            if (cardError) setCardError('');
                          }}
                          placeholder="MM/YY"
                          aria-label="Card expiry date"
                          className="h-9 px-3 rounded-xl bg-black/70 border border-white/[0.12] focus:border-white/40 text-xs font-mono-nums text-white placeholder:text-[#666] outline-none"
                        />
                        <div className="h-9 px-3 rounded-xl bg-black/70 border border-white/[0.12] focus-within:border-white/40 flex items-center gap-2">
                          <Lock className="w-3 h-3 text-[#6E6E73] shrink-0" />
                          <input
                            type="password"
                            inputMode="numeric"
                            autoComplete="cc-csc"
                            maxLength={detectedCardBrand.cvvLength}
                            value={cardCvv}
                            onFocus={() => setIsCardFlipped(true)}
                            onBlur={() => setIsCardFlipped(false)}
                            onChange={(e) => {
                              setCardCvv(e.target.value.replace(/\D/g, '').slice(0, detectedCardBrand.cvvLength));
                              if (cardError) setCardError('');
                            }}
                            placeholder={detectedCardBrand.cvvLength === 4 ? 'CID (4)' : 'CVV (3)'}
                            aria-label="Card security code"
                            className="flex-1 min-w-0 bg-transparent text-xs font-mono-nums text-white placeholder:text-[#666] outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  ) : usesNexusPush ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[#D4D4D8]">
                          Nexus StunPay · Mobile Number
                        </span>
                        {detectedCarrierName ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#4ADE80]">
                            <Check className="w-3 h-3" />
                            {detectedCarrierName}
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#7E8696]">M-Pesa · Airtel · Yas · HaloPesa</span>
                        )}
                      </div>
                      <div className="h-10 px-2.5 rounded-xl bg-black/70 border border-white/[0.12] focus-within:border-[#10B981]/60 flex items-center gap-2.5 transition-colors">
                        <PaymentMethodIcon
                          kind={activeMethod?.kind || 'wallet'}
                          mobileBrand={activeMethod?.mobileBrand}
                          iconSrc={activeMethod?.iconSrc}
                          iconCircle={activeMethod?.iconCircle}
                          iconScale={activeMethod?.iconScale}
                          size="xs"
                        />
                        <input
                          type="tel"
                          inputMode="tel"
                          value={localPhone}
                          onChange={(e) => handlePhoneInputChange(e.target.value)}
                          placeholder="0712 345 678 (auto-detects carrier)"
                          aria-label={`${activeMethod?.fullName || 'Nexus StunPay'} phone number`}
                          className="flex-1 min-w-0 bg-transparent text-xs font-mono-nums text-white placeholder:text-[#666] outline-none"
                        />
                      </div>
                    </div>
                  ) : activeMethod?.kind === 'paypal' ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[#D4D4D8]">PayPal Express</span>
                        <span className="text-[10px] text-[#4ADE80]">Instant Checkout</span>
                      </div>
                      <input
                        type="email"
                        value={paypalEmail}
                        onChange={(e) => {
                          setPaypalEmail(e.target.value);
                          if (mmError) setMmError('');
                        }}
                        placeholder="PayPal email (optional for Express)"
                        aria-label="PayPal email"
                        className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/[0.12] focus:border-[#10B981]/60 text-xs text-white placeholder:text-[#666] outline-none"
                      />
                    </div>
                  ) : activeMethod?.kind === 'bank' ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[#D4D4D8]">Bank / SWIFT Wire</span>
                        <span className="text-[10px] text-[#9CA3AF] font-mono-nums">Ref · #{uidMask}</span>
                      </div>
                      <input
                        type="text"
                        maxLength={60}
                        value={bankRef}
                        onChange={(e) => {
                          setBankRef(e.target.value);
                          if (mmError) setMmError('');
                        }}
                        placeholder="Account holder or transfer ref (optional)"
                        aria-label="Bank reference"
                        className="w-full h-10 px-3 rounded-xl bg-black/70 border border-white/[0.12] focus:border-[#10B981]/60 text-xs text-white placeholder:text-[#666] outline-none"
                      />
                    </div>
                  ) : activeMethod?.kind === 'crypto' ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[#D4D4D8]">Crypto Network</span>
                        <span className="text-[10px] text-[#4ADE80] font-mono-nums">{cryptoNetwork}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['USDT-TRC20', 'USDT-ERC20', 'BTC'] as const).map((net) => (
                          <button
                            key={net}
                            type="button"
                            onClick={() => setCryptoNetwork(net)}
                            className={`h-9 rounded-xl text-[11px] font-mono-nums font-medium border transition-colors ${
                              cryptoNetwork === net
                                ? 'bg-[#10B981]/20 border-[#10B981] text-[#4ADE80]'
                                : 'bg-black/60 border-white/10 text-[#9CA3AF] hover:text-white'
                            }`}
                          >
                            {net.replace('USDT-', '')}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {title} · {selectedOption?.label}
                        </p>
                        <p className="text-[11px] text-[#8E8E93] truncate">
                          One-tap checkout with {activeMethod?.fullName}
                        </p>
                      </div>
                      <CreditCard className="w-4 h-4 text-[#7E8696] shrink-0" />
                    </div>
                  )}

                  {/* Terms + Notice */}
                  <div className="space-y-1">
                    <label className="flex items-center gap-2 text-[11px] text-[#9CA3AF] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(termsAccepted)}
                        onChange={(e) => onToggleTermsAccepted(e.target.checked)}
                        className="accent-[#10B981] w-3.5 h-3.5 shrink-0"
                      />
                      <span className="truncate">
                        I accept{' '}
                        <button
                          type="button"
                          onClick={() => setTab('more')}
                          className="text-white underline font-medium"
                        >
                          {termsLinkLabel}
                        </button>
                      </span>
                    </label>
                    {inlineNotice && (
                      <div className="flex items-start justify-between gap-2 text-[11px] text-red-400">
                        <p className="flex items-start gap-1 min-w-0">
                          <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
                          <span className="break-words leading-snug">{inlineNotice}</span>
                        </p>
                        {gatewayCanFallback && (
                          <button
                            type="button"
                            onClick={() => void executePaymentSubmit(true)}
                            className="px-2.5 py-1 rounded-lg bg-[#10B981] hover:bg-[#34D399] text-[#052E1C] text-[10px] font-bold whitespace-nowrap shrink-0 transition-colors"
                          >
                            Test Sandbox
                          </button>
                        )}
                      </div>
                    )}
                    {(showRefRecovery || Boolean(recoveryRefInput) || phase === 'error') && (
                      <div className="pt-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={recoveryRefInput}
                          onChange={(e) => setRecoveryRefInput(e.target.value)}
                          placeholder="Already paid? Paste Nexus Ref"
                          aria-label="Nexus payment reference"
                          className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-black/70 border border-white/10 text-[10px] font-mono-nums text-white placeholder:text-[#666] outline-none focus:border-[#10B981]/60"
                        />
                        <button
                          type="button"
                          onClick={handleRecoverExistingRef}
                          disabled={mmBusy || !recoveryRefInput.trim()}
                          className="h-7 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-white whitespace-nowrap shrink-0 disabled:opacity-40"
                        >
                          Verify Ref
                        </button>
                      </div>
                    )}
                    {!showRefRecovery && !recoveryRefInput && phase !== 'error' && (
                      <button
                        type="button"
                        onClick={() => setShowRefRecovery(true)}
                        className="text-[10px] text-[#8E8E93] hover:text-[#4ADE80] underline text-left"
                      >
                        Already paid? Verify Nexus Ref
                      </button>
                    )}
                  </div>

                  {/* Primary Action Row — Green Pay Button with Money Icon */}
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={disabled || mmBusy || isMethodDisabled(selectedProvider)}
                      className="flex-1 h-10 px-4 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#052E1C] disabled:opacity-45 text-xs font-bold transition-all active:scale-[0.98] inline-flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(16,185,129,0.22)]"
                    >
                      {mmBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Banknote className="w-4 h-4" />
                      )}
                      <span>{isMobileMoneyActive ? 'Pay' : primaryCtaLabel === 'Activate VIP' || primaryCtaLabel === 'Subscribe' ? 'Pay' : primaryCtaLabel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab(isMobileMoneyActive ? 'mobile_money' : 'methods')}
                      className="h-10 px-3.5 rounded-xl bg-[#1E1E22] text-[#E5E5E5] hover:bg-[#2A2A30] border border-white/[0.08] text-[11px] font-medium whitespace-nowrap shrink-0"
                    >
                      {isMobileMoneyActive ? 'Carriers' : 'Methods'}
                    </button>
                  </div>
                </section>
              </div>

              {/* Right Column (5/12 on Desktop): Balanced Option & Method Tiles */}
              <div className="contents lg:flex lg:flex-col lg:col-span-5 lg:gap-3 lg:min-h-0">
                {/* 2. Duration / Plan Selector Tile */}
                <div className="order-2 lg:order-none grid grid-cols-2 lg:grid-cols-1 gap-3 flex-[0.88] lg:flex-[1.05] min-h-0">
                  <div className="rounded-[22px] p-3.5 bg-[#121214] border border-white/[0.08] flex flex-col justify-between min-h-0">
                    <div>
                      <p className="text-xs font-semibold text-white">{billingTileTitle}</p>
                      <p className="text-[11px] text-[#8E8E93] truncate mt-0.5">
                        {selectedOption?.fullLabel}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1 h-3.5">
                        {options.map((opt) => {
                          const isActive = opt.id === selectedOptionId;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onSelectOption(opt.id)}
                              style={{
                                backgroundColor: opt.barColor,
                                flexGrow: opt.barFlex,
                              }}
                              title={opt.fullLabel}
                              aria-label={`Select ${opt.fullLabel}`}
                              className={`h-full rounded-full transition-all duration-150 ${
                                isActive
                                  ? 'opacity-100 ring-2 ring-white ring-offset-1 ring-offset-[#121214] scale-y-110'
                                  : 'opacity-40 hover:opacity-80'
                              }`}
                            />
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono-nums text-[#8E8E93]">
                        {options.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onSelectOption(opt.id)}
                            className={`transition-colors ${
                              opt.id === selectedOptionId ? 'text-white font-semibold' : 'hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Payment Methods Quick Strip */}
                  <div className="rounded-[22px] p-3.5 bg-[#121214] border border-white/[0.08] flex flex-col justify-between min-h-0">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-semibold text-white">Method</p>
                      <span className="text-[10px] text-[#8E8E93] truncate">{activeMethod?.shortName}</span>
                    </div>

                    <div className="flex items-center">
                      {paymentMethods.slice(0, 4).map((method, idx) => {
                        const isMobileIcon = method.kind === 'mobile_money' && !method.mobileBrand;
                        const active = isMobileIcon
                          ? isMobileMoneyActive
                          : method.providerValue === selectedProvider;
                        const isStripDisabled =
                          isMethodDisabled(method.id) || isMethodDisabled(method.providerValue);
                        return (
                          <button
                            key={method.id}
                            type="button"
                            disabled={isStripDisabled}
                            onClick={() => {
                              if (!isStripDisabled) handleSelectPaymentMethod(method);
                            }}
                            title={
                              isStripDisabled
                                ? `${method.fullName} (Deactive)`
                                : isMobileIcon
                                  ? 'Mobile Money (All carriers)'
                                  : method.fullName
                            }
                            aria-label={
                              isStripDisabled
                                ? `${method.fullName} is deactivated`
                                : isMobileIcon
                                  ? 'Choose Mobile Money carrier'
                                  : `Pay with ${method.fullName}`
                            }
                            className={`${idx > 0 ? '-ml-1.5' : ''} rounded-[10px] transition-transform ${
                              isStripDisabled
                                ? 'opacity-25 grayscale cursor-not-allowed'
                                : active
                                  ? 'z-20 scale-110 ring-2 ring-white active:scale-95'
                                  : 'z-10 opacity-85 hover:opacity-100 hover:z-20 active:scale-95'
                            }`}
                          >
                            <PaymentMethodIcon
                              kind={method.kind}
                              mobileBrand={isMobileIcon && active ? activeMethod?.mobileBrand : method.mobileBrand}
                              size="xs"
                            />
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setTab('methods')}
                        title="View all payment methods"
                        aria-label="View all payment methods"
                        className="-ml-1.5 z-0 w-7 h-7 rounded-[9px] bg-[#242426] border border-white/10 text-[10px] font-semibold text-white flex items-center justify-center hover:bg-[#323236]"
                      >
                        +{Math.max(0, paymentMethods.length - 4)}
                      </button>
                    </div>
                  </div>
                </div>

                {/* 3. Quick Utility Row — Benefits & All Methods */}
                <div className="order-3 lg:order-none grid grid-cols-[44px_1fr_1fr] gap-2.5 flex-[0.82] lg:flex-[0.85] min-h-0">
                  <div className="flex flex-col gap-2 min-h-0">
                    <button
                      type="button"
                      onClick={() => setTab('more')}
                      title="Terms & Options"
                      aria-label="Terms and options"
                      className="flex-1 min-h-0 rounded-[14px] bg-[#121214] border border-white/[0.08] flex items-center justify-center text-[#E5E5E5] hover:bg-[#1C1C20] transition-colors"
                    >
                      <QrCode className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('mobile_money')}
                      title="Mobile Money carriers"
                      aria-label="Mobile Money carriers"
                      className="flex-1 min-h-0 rounded-[14px] bg-[#121214] border border-white/[0.08] flex items-center justify-center text-[#E5E5E5] hover:bg-[#1C1C20] transition-colors"
                    >
                      <Smartphone className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setTab('benefits')}
                    className="rounded-[22px] p-3.5 bg-[#121214] border border-white/[0.08] hover:bg-[#1A1A1E] text-left flex flex-col justify-between min-h-0 transition-colors"
                  >
                    <span className="w-8 h-8 rounded-[10px] bg-white/[0.06] flex items-center justify-center text-white">
                      <GraduationCap className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{benefitsTileTitle}</p>
                      <p className="text-[10px] text-[#8E8E93] truncate">
                        {benefitsTileSubtext || `${benefits.length} included`}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('methods')}
                    className="rounded-[22px] p-3.5 bg-[#121214] border border-white/[0.08] hover:bg-[#1A1A1E] text-left flex flex-col justify-between min-h-0 transition-colors"
                  >
                    <span className="w-8 h-8 rounded-[10px] bg-white/[0.06] flex items-center justify-center text-white">
                      <LayoutGrid className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">All Methods</p>
                      <p className="text-[10px] text-[#8E8E93] truncate">
                        {(() => {
                          const activeTop = paymentMethods.filter(
                            (m) => !m.disconnected && !isMethodDisabled(m.id) && !isMethodDisabled(m.providerValue)
                          ).length;
                          const activeCarriers = MOBILE_MONEY_METHODS.filter(
                            (c) => !c.disconnected && !disabledSet.has(c.id)
                          ).length;
                          const hasMobileRow = paymentMethods.some(
                            (m) => m.id === 'mobile_money' && !m.disconnected && !isMethodDisabled(m.id)
                          );
                          return `${Math.max(0, activeTop - (hasMobileRow ? 1 : 0) + activeCarriers)} active`;
                        })()}
                      </p>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom 4-Tab Mini Nav */}
        {phase !== 'confirmed' && phase !== 'verifying' && (
          <nav
            aria-label="Checkout sections"
            className="shrink-0 h-11 grid grid-cols-4 items-center border-t border-white/[0.06] pt-1 -mx-1"
          >
            {(
              [
                { id: 'main', label: primaryTabLabel, Icon: Home },
                { id: 'methods', label: 'Payment', Icon: BarChart2 },
                { id: 'benefits', label: benefitsTabLabel, Icon: ShieldCheck },
                { id: 'more', label: 'More', Icon: MoreHorizontal },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = tab === id || (id === 'methods' && tab === 'mobile_money');
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`flex flex-col items-center justify-center gap-0.5 py-1 transition-colors ${
                    active ? 'text-white' : 'text-[#6E6E73] hover:text-[#A3A3A3]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] font-medium leading-none">{label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </form>
    </div>
  );
}
