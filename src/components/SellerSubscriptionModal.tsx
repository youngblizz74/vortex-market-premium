import { useEffect, useMemo, useState } from 'react';
import type { SellerPlan, SellerSubscription, UserPrivate } from '../types/marketplace';
import {
  completeSellerSubscriptionPurchase,
  SELLER_PLANS,
  SELLER_TERMS_TEXT,
} from '../lib/sellerService';
import { resolvePaymentMethods } from '../lib/paymentMethods';
import { usePreferences } from '../contexts/PreferencesContext';
import {
  SubscriptionBentoShell,
  type BentoVerifiedPaymentMeta,
  type SubscriptionBentoPlanOption,
} from './SubscriptionBentoShell';

interface SellerSubscriptionModalProps {
  user: UserPrivate;
  plans?: SellerPlan[];
  currentSubscription: SellerSubscription | null;
  initialPlanId?: string;
  onClose: () => void;
  onSuccess: (sub: SellerSubscription) => void;
}

const SEGMENT_COLORS = ['#7C3AED', '#22C55E', '#FACC15', '#38BDF8'];

export function SellerSubscriptionModal({
  user,
  plans,
  currentSubscription,
  initialPlanId,
  onClose,
  onSuccess,
}: SellerSubscriptionModalProps) {
  const { currency, formatPrice, platformSettings } = usePreferences();
  const sellerMasterActive = platformSettings.enableSellerSubscriptions !== false;
  const paymentMethods = useMemo(() => resolvePaymentMethods(), []);
  const availablePlans = useMemo(() => {
    return plans && plans.length > 0 ? plans : SELLER_PLANS;
  }, [plans]);

  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    initialPlanId || currentSubscription?.planId || availablePlans[0].id
  );
  useEffect(() => {
    if (initialPlanId) {
      setSelectedPlanId(initialPlanId);
    }
  }, [initialPlanId]);
  const [provider, setProvider] = useState<string>(paymentMethods[0].providerValue);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [phase, setPhase] = useState<'form' | 'verifying' | 'confirmed' | 'error'>('form');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedSub, setConfirmedSub] = useState<SellerSubscription | null>(null);

  const selectedPlan = availablePlans.find((p) => p.id === selectedPlanId) || availablePlans[0];
  const isPlanDeactivated = !sellerMasterActive || selectedPlan?.active === false;
  const isRenewal = Boolean(currentSubscription && currentSubscription.expiresAtMs > Date.now());
  const nowMs = Date.now();
  const estStartMs =
    isRenewal && currentSubscription ? currentSubscription.expiresAtMs : nowMs;
  const estEndMs = estStartMs + selectedPlan.billingMonths * 30 * 86400_000;

  const planOptions: SubscriptionBentoPlanOption[] = useMemo(
    () =>
      availablePlans.map((plan, idx) => ({
        id: plan.id,
        label: `${plan.billingMonths}m`,
        fullLabel: plan.name,
        priceUsd: plan.priceUsd,
        sublabel:
          !sellerMasterActive || plan.active === false
            ? 'Plan Deactivated'
            : plan.badge || `Per ${plan.billingMonths === 1 ? 'month' : `${plan.billingMonths} mo`}`,
        barColor: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
        barFlex: idx === 0 ? 2.1 : idx === 1 ? 1.5 : 1.2,
      })),
    [availablePlans, sellerMasterActive]
  );

  const handleSubscribe = async (e: React.FormEvent, paymentMeta?: BentoVerifiedPaymentMeta) => {
    e.preventDefault();
    if (phase === 'verifying') return;
    if (isPlanDeactivated) {
      setPhase('error');
      setErrorMsg('Plan is deactivated by the administrator.');
      return;
    }
    if (!termsAccepted) {
      setPhase('error');
      setErrorMsg('Please accept the Seller Subscription Terms first.');
      return;
    }

    setPhase('verifying');
    setErrorMsg('');

    const res = await completeSellerSubscriptionPurchase({
      user,
      planId: selectedPlan.id,
      provider: paymentMeta?.provider || provider,
      termsAccepted,
      currentSubscription,
      simulateFailure,
      paymentTxId: paymentMeta?.paymentTxId,
      paymentRef: paymentMeta?.paymentRef,
      paymentMode: paymentMeta?.mode,
    });

    if (res.ok && res.subscription) {
      setConfirmedSub(res.subscription);
      setPhase('confirmed');
      return;
    }

    setPhase('error');
    setErrorMsg(res.message);
  };

  return (
    <SubscriptionBentoShell
      title="Seller License"
      walletLabel="Pay · Seller"
      accountName={user.displayName}
      accountUid={user.uid}
      contextLabel={isRenewal ? 'Renewal' : selectedPlan.name}
      accessPeriodText={`${new Date(estStartMs).toLocaleDateString()} — ${new Date(estEndMs).toLocaleDateString()}`}
      selectedOptionId={selectedPlan.id}
      options={planOptions}
      onSelectOption={(id) => {
        setSelectedPlanId(id);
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
      benefits={selectedPlan.features}
      termsText={SELLER_TERMS_TEXT}
      termsAccepted={termsAccepted}
      onToggleTermsAccepted={(accepted) => {
        setTermsAccepted(accepted);
        if (accepted && phase === 'error') setPhase('form');
      }}
      termsLinkLabel="Seller Terms"
      primaryCtaLabel={isRenewal ? 'Renew Plan' : 'Subscribe'}
      onSubmit={handleSubscribe}
      onClose={onClose}
      disabled={isPlanDeactivated}
      phase={phase}
      errorMessage={errorMsg}
      eligibilityErrors={isPlanDeactivated ? ['Plan is deactivated by the administrator.'] : []}
      sandboxEnabled
      simulateFailure={simulateFailure}
      onSimulateFailureChange={setSimulateFailure}
      confirmedHeading="Developer Portal Unlocked"
      confirmedSubtitle={
        confirmedSub ? `${confirmedSub.planName} is active and verified.` : undefined
      }
      confirmedRefLabel={confirmedSub?.lastPaymentId}
      confirmedAmountUsd={confirmedSub?.pricePaid}
      confirmedCurrency={confirmedSub?.currency || 'USD'}
      confirmedExpiresText={
        confirmedSub ? new Date(confirmedSub.expiresAtMs).toLocaleDateString() : undefined
      }
      confirmedCtaLabel="Open Developer Portal"
      onConfirmedAction={() => {
        if (confirmedSub) onSuccess(confirmedSub);
      }}
      displayCurrency={currency}
      formatPrice={formatPrice}
      planCurrency="USD"
    />
  );
}
