import { useMemo, useState } from 'react';
import type {
  UserPrivate,
  VipEligibilitySettings,
  VipMembership,
  VipMembershipPayment,
  VipPlan,
} from '../types/marketplace';
import { evaluateUserEligibility } from '../lib/vipEngine';
import { completeVipMembershipPurchase } from '../lib/vipService';
import { resolvePaymentMethods } from '../lib/paymentMethods';
import { usePreferences } from '../contexts/PreferencesContext';
import {
  SubscriptionBentoShell,
  type BentoVerifiedPaymentMeta,
  type SubscriptionBentoPlanOption,
} from './SubscriptionBentoShell';

interface VipCheckoutModalProps {
  user: UserPrivate;
  isSeller: boolean;
  plan: VipPlan;
  initialMonths?: number;
  settings: VipEligibilitySettings;
  currentMembership: VipMembership | null;
  onClose: () => void;
  onSuccess: (membership: VipMembership, payment: VipMembershipPayment) => void;
  onFailedPayment?: (payment: VipMembershipPayment) => void;
}

const SEGMENT_COLORS = ['#7C3AED', '#F87171', '#22C55E', '#FACC15', '#38BDF8'];

export function VipCheckoutModal({
  user,
  isSeller,
  plan,
  initialMonths,
  settings,
  currentMembership,
  onClose,
  onSuccess,
  onFailedPayment,
}: VipCheckoutModalProps) {
  const { currency, formatPrice, platformSettings } = usePreferences();
  const planDeactivated = platformSettings.enableVipSubscriptions === false || plan.status !== 'active';
  const enabledDurations = useMemo(
    () => plan.durations.filter((d) => d.enabled),
    [plan.durations]
  );

  const paymentMethods = useMemo(
    () => resolvePaymentMethods(settings.paymentProviders),
    [settings.paymentProviders]
  );

  const [selectedMonths, setSelectedMonths] = useState<number>(
    initialMonths && enabledDurations.some((d) => d.months === initialMonths)
      ? initialMonths
      : enabledDurations[0]?.months || 1
  );
  const [provider, setProvider] = useState<string>(paymentMethods[0].providerValue);
  const [countryOverride, setCountryOverride] = useState<string>(user.country || '');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [phase, setPhase] = useState<'form' | 'verifying' | 'confirmed' | 'error'>('form');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedPayment, setConfirmedPayment] = useState<VipMembershipPayment | null>(null);
  const [confirmedMembership, setConfirmedMembership] = useState<VipMembership | null>(null);

  const selectedDuration = useMemo(
    () => enabledDurations.find((d) => d.months === selectedMonths) || enabledDurations[0],
    [enabledDurations, selectedMonths]
  );

  const eligibility = useMemo(
    () =>
      evaluateUserEligibility({
        user,
        settings,
        plan,
        membership: currentMembership,
        countryOverride,
      }),
    [countryOverride, currentMembership, plan, settings, user]
  );

  const isUpgrade = Boolean(currentMembership && currentMembership.tier !== plan.tier);
  const isRenewal = Boolean(currentMembership && currentMembership.tier === plan.tier);
  const nowMs = Date.now();
  const estStartMs =
    isRenewal && currentMembership && currentMembership.expiresAtMs > nowMs
      ? currentMembership.expiresAtMs
      : nowMs;
  const estEndMs = estStartMs + (selectedDuration?.months || 1) * 30 * 86400_000;

  const planOptions: SubscriptionBentoPlanOption[] = useMemo(
    () =>
      enabledDurations.map((d, idx) => ({
        id: String(d.months),
        label: `${d.months}m`,
        fullLabel: `${d.months} ${d.months === 1 ? 'Month' : 'Months'}`,
        priceUsd: d.price,
        sublabel: d.label || `${d.months} ${d.months === 1 ? 'month' : 'months'}`,
        barColor: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
        barFlex: idx === 0 ? 2.4 : idx === 1 ? 1.5 : 1.1,
      })),
    [enabledDurations]
  );

  const handleCheckout = async (e: React.FormEvent, paymentMeta?: BentoVerifiedPaymentMeta) => {
    e.preventDefault();
    if (!selectedDuration || phase === 'verifying') return;
    if (planDeactivated) {
      setPhase('error');
      setErrorMsg('Plan is deactivated by the administrator.');
      return;
    }
    if (!eligibility.eligible) {
      setPhase('error');
      setErrorMsg(eligibility.reasons[0] || 'Account eligibility requirements are not met.');
      return;
    }
    if (!termsAccepted) {
      setPhase('error');
      setErrorMsg('Please accept the VIP Membership Terms first.');
      return;
    }

    setPhase('verifying');
    setErrorMsg('');

    const res = await completeVipMembershipPurchase({
      user,
      isSeller,
      plan,
      durationMonths: selectedDuration.months,
      provider: paymentMeta?.provider || provider,
      termsAccepted,
      settings,
      currentMembership,
      countryOverride: countryOverride.trim() || undefined,
      simulateFailure,
      paymentTxId: paymentMeta?.paymentTxId,
      paymentRef: paymentMeta?.paymentRef,
      paymentMode: paymentMeta?.mode,
    });

    if (res.ok && res.membership && res.payment) {
      setConfirmedMembership(res.membership);
      setConfirmedPayment(res.payment);
      setPhase('confirmed');
      return;
    }

    if (res.payment && onFailedPayment) {
      onFailedPayment(res.payment);
    }
    setPhase('error');
    setErrorMsg(res.message);
  };

  return (
    <SubscriptionBentoShell
      title={plan.name}
      walletLabel="Pay · VIP"
      accountName={user.displayName}
      accountUid={user.uid}
      contextLabel={isUpgrade ? 'Upgrade' : isRenewal ? 'Renewal' : 'Checkout'}
      accessPeriodText={`${new Date(estStartMs).toLocaleDateString()} — ${new Date(estEndMs).toLocaleDateString()}`}
      selectedOptionId={String(selectedDuration?.months || 1)}
      options={planOptions}
      onSelectOption={(id) => {
        setSelectedMonths(Number(id));
        if (phase === 'error') setPhase('form');
      }}
      paymentMethods={paymentMethods}
      selectedProvider={provider}
      onSelectProvider={(p) => {
        setProvider(p);
        if (phase === 'error') {
          setPhase('form');
          setErrorMsg('');
        }
      }}
      benefits={plan.benefits}
      extraBenefitLine={
        isSeller
          ? `VIP Seller fee: ${settings.vipSellerCommissionRate}% platform (${100 - settings.vipSellerCommissionRate}% payout)`
          : undefined
      }
      termsText={settings.vipTermsText}
      termsAccepted={termsAccepted}
      onToggleTermsAccepted={(accepted) => {
        setTermsAccepted(accepted);
        if (accepted && phase === 'error') setPhase('form');
      }}
      termsLinkLabel="VIP Membership Terms"
      primaryCtaLabel={isUpgrade ? 'Upgrade' : isRenewal ? 'Renew Now' : 'Activate VIP'}
      onSubmit={handleCheckout}
      onClose={onClose}
      disabled={!eligibility.eligible || planDeactivated}
      phase={phase}
      errorMessage={errorMsg}
      eligibilityErrors={[
        ...(planDeactivated ? ['Plan is deactivated by the administrator.'] : []),
        ...(eligibility.eligible ? [] : eligibility.reasons),
      ]}
      showCountryField={settings.eligibleCountries.length > 0 || plan.availableCountries.length > 0}
      countryValue={countryOverride}
      onCountryChange={setCountryOverride}
      sandboxEnabled={settings.sandboxPaymentsEnabled}
      simulateFailure={simulateFailure}
      onSimulateFailureChange={setSimulateFailure}
      confirmedHeading={confirmedMembership?.planName}
      confirmedSubtitle="Your VIP membership is active and verified on the server."
      confirmedRefLabel={confirmedPayment?.transactionRef}
      confirmedAmountUsd={confirmedPayment?.totalAmount}
      confirmedCurrency={confirmedPayment?.currency || plan.currency}
      confirmedExpiresText={
        confirmedMembership ? new Date(confirmedMembership.expiresAtMs).toLocaleDateString() : undefined
      }
      confirmedCtaLabel="Enter VIP Dashboard"
      onConfirmedAction={() => {
        if (confirmedMembership && confirmedPayment) {
          onSuccess(confirmedMembership, confirmedPayment);
        }
      }}
      displayCurrency={currency}
      formatPrice={formatPrice}
      planCurrency={plan.currency}
    />
  );
}
