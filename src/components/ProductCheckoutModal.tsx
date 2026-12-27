import { useMemo, useState } from 'react';
import type {
  AppEntry,
  UnlockedAppRecord,
  UserPrivate,
  VipEligibilitySettings,
  VipMembership,
  VipOffer,
  VipOrder,
  VipPlan,
} from '../types/marketplace';
import { resolveAppVipAccess } from '../lib/vipEngine';
import { resolvePaymentMethods } from '../lib/paymentMethods';
import { formatAppDisplayPrice } from '../lib/rewards';
import { usePreferences } from '../contexts/PreferencesContext';
import {
  SubscriptionBentoShell,
  type BentoVerifiedPaymentMeta,
  type SubscriptionBentoPlanOption,
} from './SubscriptionBentoShell';

interface ProductCheckoutModalProps {
  user: UserPrivate;
  app: AppEntry;
  bundledApps?: AppEntry[];
  membership: VipMembership | null;
  plans: VipPlan[];
  offers: VipOffer[];
  settings: VipEligibilitySettings;
  isUnlocked: boolean;
  onConfirmPurchase: (paymentMeta?: BentoVerifiedPaymentMeta) => Promise<{
    ok: boolean;
    message: string;
    order?: VipOrder;
    unlocked?: UnlockedAppRecord[];
  }>;
  onComplete: (result: {
    ok: boolean;
    message: string;
    order?: VipOrder;
    unlocked?: UnlockedAppRecord[];
  }) => void;
  onClose: () => void;
}

const PRODUCT_TERMS_TEXT =
  'Digital purchases grant a permanent account-bound license to download and receive approved updates for the unlocked package(s) on Vortex Premium Market. Payments are verified on the server before entitlement activation. Prices displayed in non-USD currencies are approximate estimates; settlement is verified in USD.';

export function ProductCheckoutModal({
  user,
  app,
  bundledApps,
  membership,
  plans,
  offers,
  settings,
  isUnlocked,
  onConfirmPurchase,
  onComplete,
  onClose,
}: ProductCheckoutModalProps) {
  const { currency, formatPrice } = usePreferences();
  const paymentMethods = useMemo(
    () => resolvePaymentMethods(settings.paymentProviders),
    [settings.paymentProviders]
  );

  const vipRes = useMemo(
    () =>
      resolveAppVipAccess({
        app,
        membership,
        plans,
        offers,
        settings,
        isUnlocked,
      }),
    [app, isUnlocked, membership, offers, plans, settings]
  );

  const [provider, setProvider] = useState<string>(paymentMethods[0].providerValue);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [phase, setPhase] = useState<'form' | 'verifying' | 'confirmed' | 'error'>('form');
  const [errorMsg, setErrorMsg] = useState('');
  const [resultData, setResultData] = useState<{
    ok: boolean;
    message: string;
    order?: VipOrder;
    unlocked?: UnlockedAppRecord[];
  } | null>(null);

  const isBundle = Boolean(bundledApps && bundledApps.length > 1);
  const finalUsd = vipRes.finalPriceUsd;
  const listUsd = vipRes.listPriceUsd;
  const checkoutFormatPrice = (usd: number) =>
    formatAppDisplayPrice(app, currency, formatPrice, { overrideUsd: usd });

  const summaryOptions: SubscriptionBentoPlanOption[] = useMemo(() => {
    const items: SubscriptionBentoPlanOption[] = [
      {
        id: 'total',
        label: 'Due',
        fullLabel: isBundle ? `Bundle (${bundledApps!.length} items)` : app.title,
        priceUsd: finalUsd,
        sublabel:
          vipRes.discountPct > 0
            ? `Saved ${vipRes.discountPct}% VIP (${checkoutFormatPrice(vipRes.discountUsd)})`
            : `List ${checkoutFormatPrice(listUsd)}`,
        barColor: '#22C55E',
        barFlex: 2.2,
      },
    ];
    if (vipRes.discountUsd > 0) {
      items.push({
        id: 'list',
        label: 'List',
        fullLabel: 'Standard price',
        priceUsd: finalUsd,
        sublabel: `Regular ${checkoutFormatPrice(listUsd)} · You save ${checkoutFormatPrice(vipRes.discountUsd)}`,
        barColor: '#7C3AED',
        barFlex: 1.4,
      });
    }
    return items;
  }, [app, bundledApps, currency, finalUsd, formatPrice, isBundle, listUsd, vipRes.discountPct, vipRes.discountUsd]);

  const [selectedOptionId, setSelectedOptionId] = useState('total');

  const includedBenefits = useMemo(() => {
    if (isBundle && bundledApps) {
      return bundledApps.map((b) => `${b.title} · v${b.currentVersion} (${b.fileSizeLabel})`);
    }
    const list = [
      `Permanent access to ${app.title} (v${app.currentVersion})`,
      `Verified SHA-256 package (${app.fileSizeLabel})`,
      'Includes future approved version updates',
      'Instant unlock synced to your Vortex account',
    ];
    if (vipRes.discountPct > 0) {
      list.unshift(`VIP discount applied: -${vipRes.discountPct}% (${checkoutFormatPrice(vipRes.discountUsd)} saved)`);
    }
    return list;
  }, [app, bundledApps, currency, formatPrice, isBundle, vipRes.discountPct, vipRes.discountUsd]);

  const handleSubmit = async (e: React.FormEvent, paymentMeta?: BentoVerifiedPaymentMeta) => {
    e.preventDefault();
    if (phase === 'verifying') return;
    if (!termsAccepted) {
      setPhase('error');
      setErrorMsg('Please accept the Purchase Terms to continue.');
      return;
    }

    setPhase('verifying');
    setErrorMsg('');
    try {
      const res = await onConfirmPurchase(paymentMeta);
      if (res.ok) {
        setResultData(res);
        setPhase('confirmed');
        return;
      }
      setPhase('error');
      setErrorMsg(res.message || 'Could not complete purchase.');
    } catch (err) {
      setPhase('error');
      setErrorMsg(err instanceof Error ? err.message : 'Purchase failed.');
    }
  };

  return (
    <SubscriptionBentoShell
      title={app.title}
      walletLabel={isBundle ? 'Pay · Bundle' : 'Pay · Order'}
      accountName={user.displayName}
      accountUid={user.uid}
      contextLabel={isBundle ? `${bundledApps!.length} items` : app.developerName}
      accessPeriodText="Permanent License"
      selectedOptionId={selectedOptionId}
      options={summaryOptions}
      onSelectOption={setSelectedOptionId}
      paymentMethods={paymentMethods}
      selectedProvider={provider}
      onSelectProvider={(p) => {
        setProvider(p);
        if (phase === 'error') {
          setPhase('form');
          setErrorMsg('');
        }
      }}
      benefits={includedBenefits}
      termsText={PRODUCT_TERMS_TEXT}
      termsAccepted={termsAccepted}
      onToggleTermsAccepted={(accepted) => {
        setTermsAccepted(accepted);
        if (accepted && phase === 'error') setPhase('form');
      }}
      termsLinkLabel="Purchase Terms"
      primaryCtaLabel={finalUsd === 0 ? 'Claim Free' : 'Pay & Unlock'}
      onSubmit={handleSubmit}
      onClose={onClose}
      phase={phase}
      errorMessage={errorMsg}
      billingTileTitle="Order"
      benefitsTileTitle="Included"
      benefitsTileSubtext={isBundle ? `${bundledApps!.length} apps` : 'Permanent'}
      primaryTabLabel="Order"
      benefitsTabLabel="Included"
      walletExtraBadge={vipRes.discountPct > 0 ? `-${vipRes.discountPct}% VIP` : undefined}
      confirmedHeading={isBundle ? 'Bundle Unlocked' : `${app.title} Unlocked`}
      confirmedSubtitle="Your permanent entitlement is verified and ready to download."
      confirmedRefLabel={resultData?.order?.id?.slice(0, 14)}
      confirmedAmountUsd={resultData?.order?.finalPaidUsd ?? finalUsd}
      confirmedCurrency="USD"
      confirmedExpiresText="Lifetime"
      confirmedCtaLabel="Done"
      onConfirmedAction={() => {
        if (resultData) onComplete(resultData);
        else onClose();
      }}
      displayCurrency={currency}
      formatPrice={checkoutFormatPrice}
      planCurrency="USD"
    />
  );
}
