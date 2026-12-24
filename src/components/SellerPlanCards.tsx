import { ArrowRight, Check, ShieldCheck, Store } from 'lucide-react';
import type { SellerPlan, SellerSubscription } from '../types/marketplace';
import { SELLER_PLANS } from '../lib/sellerService';
import { usePreferences } from '../contexts/PreferencesContext';

interface SellerPlanCardsProps {
  plans?: SellerPlan[];
  isSignedIn: boolean;
  currentSubscription?: SellerSubscription | null;
  standardFeePct?: number;
  vipFeePct?: number;
  onSelectPlan: (planId: string) => void;
  onRequestAuth: () => void;
}

export function SellerPlanCards({
  plans,
  isSignedIn,
  currentSubscription,
  standardFeePct = 20,
  vipFeePct = 10,
  onSelectPlan,
  onRequestAuth,
}: SellerPlanCardsProps) {
  const { formatPrice } = usePreferences();
  const isRenewal = Boolean(currentSubscription);
  const visiblePlans = (plans && plans.length > 0 ? plans : SELLER_PLANS).filter(
    (p) => p.active !== false
  );

  return (
    <section aria-label="Seller subscription plans" className="space-y-8">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
        {visiblePlans.map((plan) => {
          const isFeatured = plan.id === 'seller-annual';
          const isPopular = plan.id === 'seller-quarterly';
          const isCurrentPlan = currentSubscription?.planId === plan.id;
          const monthlyEquivalent = plan.priceUsd / Math.max(1, plan.billingMonths);

          return (
            <article
              key={plan.id}
              className={`rounded-2xl p-6 flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5 ${
                isFeatured
                  ? 'bg-[#101815] border border-[#10B981]/50'
                  : isPopular
                  ? 'bg-[#131720] border border-white/[0.14]'
                  : 'bg-[#11141B] border border-white/[0.08]'
              }`}
            >
              <div className="space-y-5">
                {/* Clean unboxed typographic metadata kicker (no pill enclosures) */}
                <div className="space-y-2">
                  <p
                    className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${
                      isFeatured
                        ? 'text-[#34D399]'
                        : isPopular
                        ? 'text-[#D1D5DB]'
                        : 'text-[#9CA3AF]'
                    }`}
                  >
                    {plan.billingMonths === 1
                      ? '1 Month · Flexible'
                      : `${plan.billingMonths} Months · ${plan.badge || 'Publisher'}`}
                    {isCurrentPlan ? ' · Last Plan' : ''}
                  </p>

                  <h2 className="font-display text-2xl font-semibold text-[#F3F4F6] tracking-tight">
                    {plan.name}
                  </h2>

                  <p className="text-xs text-[#9CA3AF] leading-relaxed min-h-[2.5rem]">
                    {plan.description}
                  </p>
                </div>

                {/* Price block with tabular numerals */}
                <div className="pt-4 border-t border-white/[0.08] space-y-1">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-3xl font-bold text-[#F3F4F6] font-mono-nums tabular-nums">
                      {formatPrice(plan.priceUsd)}
                    </span>
                    <span className="text-xs text-[#9CA3AF]">
                      / {plan.billingMonths === 1 ? 'month' : `${plan.billingMonths} months`}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#9CA3AF] font-mono-nums tabular-nums">
                    {plan.billingMonths > 1
                      ? `Approx. ${formatPrice(monthlyEquivalent)} / month billed ${
                          plan.billingMonths === 12 ? 'yearly' : 'quarterly'
                        }`
                      : 'Cancel renewal anytime · No lock-in'}
                  </p>
                </div>

                {/* Feature checklist */}
                <ul className="space-y-2.5 pt-2">
                  {plan.features.map((feat) => (
                    <li
                      key={feat}
                      className="flex items-start gap-2.5 text-xs text-[#D1D5DB] leading-relaxed"
                    >
                      <Check
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          isFeatured ? 'text-[#34D399]' : 'text-[#10B981]'
                        }`}
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-6 mt-6 border-t border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => {
                    if (!isSignedIn) {
                      onRequestAuth();
                      return;
                    }
                    onSelectPlan(plan.id);
                  }}
                  className={`w-full h-11 px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                    isFeatured
                      ? 'bg-[#10B981] hover:bg-[#34D399] text-[#07150F]'
                      : 'bg-white/[0.07] hover:bg-white/[0.14] text-[#F3F4F6] border border-white/[0.1]'
                  }`}
                >
                  <Store className="w-4 h-4 shrink-0" />
                  <span>
                    {!isSignedIn
                      ? `Sign In for ${plan.name.replace('Seller ', '')}`
                      : isRenewal
                      ? `Renew ${plan.name.replace('Seller ', '')}`
                      : `Choose ${plan.name.replace('Seller ', '')}`}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Subtle hairline studio terms summary */}
      <div className="pt-5 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#9CA3AF]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
          <span>
            Standard payout <strong className="text-[#F3F4F6] font-semibold tabular-nums">{100 - standardFeePct}%</strong>
            {' · '}VIP Seller payout <strong className="text-[#34D399] font-semibold tabular-nums">{100 - vipFeePct}%</strong>
          </span>
        </div>
        <span className="text-[#9CA3AF]">
          Mobile Money, Card, PayPal & Crypto checkout · Instant portal activation
        </span>
      </div>
    </section>
  );
}
