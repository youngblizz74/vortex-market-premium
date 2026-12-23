import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronLeft,
  DollarSign,
  Loader2,
  Phone,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
  Zap,
  Clock,
} from 'lucide-react';
import type { PayoutMethod, SellerPayout } from '../../types/marketplace';
import { requestSellerPayout, USD_TO_TZS_RATE } from '../../lib/payoutService';
import { CustomSelect } from '../admin/CustomSelect';

interface PayoutRequestModalProps {
  sellerUid: string;
  sellerName: string;
  sellerEmail: string;
  availableBalanceUsd: number;
  escrowHoldUsd?: number;
  defaultPhone?: string;
  autoPayoutEnabled?: boolean;
  onClose: () => void;
  onPayoutSubmitted: (payout: SellerPayout) => void;
}

export function PayoutRequestModal({
  sellerUid,
  sellerName,
  sellerEmail,
  availableBalanceUsd,
  escrowHoldUsd = 0,
  defaultPhone = '',
  autoPayoutEnabled = false,
  onClose,
  onPayoutSubmitted,
}: PayoutRequestModalProps) {
  const [method, setMethod] = useState<PayoutMethod>('mpesa');
  const safeBalance = Number.isFinite(availableBalanceUsd) ? Math.max(0, availableBalanceUsd) : 0;
  const minPayout = 10;
  const [amountUsd, setAmountUsd] = useState<number>(
    safeBalance >= minPayout ? Math.floor(safeBalance * 100) / 100 : minPayout
  );
  const [phoneNumber, setPhoneNumber] = useState(defaultPhone);
  const [accountName, setAccountName] = useState(sellerName || '');
  const [bankName, setBankName] = useState('CRDB Bank');
  const [accountNumber, setAccountNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successPayout, setSuccessPayout] = useState<SellerPayout | null>(null);

  const amountTzs = Math.round((Number(amountUsd) || 0) * USD_TO_TZS_RATE);
  const belowMinBalance = safeBalance < minPayout;
  const isOverBalance = amountUsd > safeBalance;

  const setQuickAmount = (pct: number) => {
    const calculated = Math.round(safeBalance * pct * 100) / 100;
    setAmountUsd(Math.min(safeBalance, Math.max(minPayout, calculated)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (belowMinBalance) {
      setErrorMsg(
        `Your withdrawable balance is $${safeBalance.toFixed(2)}. Minimum payout is $${minPayout.toFixed(2)} USD after the 24-hour buyer escrow period.`
      );
      return;
    }

    if (amountUsd < minPayout) {
      setErrorMsg(`Minimum payout amount is $${minPayout} (${(minPayout * USD_TO_TZS_RATE).toLocaleString()} TZS).`);
      return;
    }

    if (amountUsd > safeBalance) {
      setErrorMsg(`Amount exceeds withdrawable balance of $${safeBalance.toFixed(2)}.`);
      return;
    }

    if (method === 'mpesa' || method === 'airtel') {
      const cleaned = phoneNumber.replace(/\s+/g, '');
      if (cleaned.length < 9) {
        setErrorMsg('Please enter a valid mobile money phone number (e.g., +255 754 123 456).');
        return;
      }
    }

    if (method === 'bank') {
      if (!accountNumber.trim()) {
        setErrorMsg('Please provide your bank account number.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const payout = await requestSellerPayout({
        sellerUid,
        sellerName,
        sellerEmail,
        amountUsd,
        payoutMethod: method,
        phoneNumber: phoneNumber.trim(),
        accountName: accountName.trim(),
        bankName: method === 'bank' ? bankName : undefined,
        accountNumber: method === 'bank' ? accountNumber.trim() : undefined,
      });

      setSuccessPayout(payout);
      onPayoutSubmitted(payout);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit payout request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-[#090A0F] text-[#F3F4F6] flex flex-col"
      role="dialog"
      aria-modal="true"
    >
      {/* Top Bar with Back Navigation */}
      <div className="sticky top-0 z-20 flex items-center justify-between px-4 sm:px-8 py-4 bg-[#11131B]/95 backdrop-blur-md border-b border-white/10">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-[#9CA3AF] hover:text-white bg-white/5 hover:bg-white/10 rounded-xl transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
          Back to Seller Portal
        </button>
        <div className="flex items-center gap-2">
          {autoPayoutEnabled ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono-nums text-emerald-400 font-medium">
              <Zap className="w-3.5 h-3.5" />
              Auto-Payout Enabled
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono-nums text-amber-300 font-medium">
              <Clock className="w-3.5 h-3.5" />
              Admin Approval Mode
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 text-[#9CA3AF] hover:text-white rounded-xl hover:bg-white/5 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 max-w-3xl w-full mx-auto p-4 sm:p-8 space-y-6">
        {successPayout ? (
          <div className="py-12 text-center space-y-6 max-w-lg mx-auto">
            <div className="w-16 h-16 rounded-3xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto shadow-2xl shadow-emerald-500/10">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <span className="text-xs uppercase tracking-widest text-emerald-400 font-semibold">
                {successPayout.status === 'completed' ? 'Auto-Payout Completed' : 'Payout Submitted'}
              </span>
              <h1 className="text-3xl font-display font-bold text-white">
                {successPayout.status === 'completed'
                  ? 'Disbursement Approved Automatically'
                  : 'Waiting Admin Approval'}
              </h1>
              <p className="text-sm text-[#9CA3AF] leading-relaxed">
                {successPayout.status === 'completed' ? (
                  <>
                    Your payout of <span className="font-semibold text-white">${successPayout.amountUsd.toFixed(2)} USD</span> ({successPayout.amountTzs.toLocaleString()} TZS) has been auto-approved for disbursement.
                  </>
                ) : (
                  <>
                    Your request of <span className="font-semibold text-white">${successPayout.amountUsd.toFixed(2)} USD</span> ({successPayout.amountTzs.toLocaleString()} TZS) has been queued for Admin verification.
                  </>
                )}
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#141722] border border-white/10 text-left space-y-3 font-mono-nums text-xs">
              <div className="flex justify-between text-[#9CA3AF]">
                <span>Request ID</span>
                <span className="text-white font-semibold">{successPayout.id}</span>
              </div>
              {successPayout.transactionRef && (
                <div className="flex justify-between text-[#9CA3AF]">
                  <span>Transaction Ref</span>
                  <span className="text-emerald-400 font-semibold">{successPayout.transactionRef}</span>
                </div>
              )}
              <div className="flex justify-between text-[#9CA3AF]">
                <span>Payout Method</span>
                <span className="text-emerald-400 capitalize font-semibold">{successPayout.payoutMethod}</span>
              </div>
              <div className="flex justify-between text-[#9CA3AF]">
                <span>Recipient Account</span>
                <span className="text-white">{successPayout.phoneNumber || successPayout.accountNumber}</span>
              </div>
              <div className="flex justify-between text-[#9CA3AF]">
                <span>Recipient Name</span>
                <span className="text-white">{successPayout.accountName}</span>
              </div>
              <div className="flex justify-between text-[#9CA3AF] border-t border-white/10 pt-2">
                <span>Approval Status</span>
                <span className={successPayout.status === 'completed' ? 'text-emerald-400' : 'text-amber-400'}>
                  {successPayout.status === 'completed' ? 'Auto-Approved' : 'Pending Admin Review'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-3.5 px-6 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-[#090A0F] font-bold text-sm transition-all shadow-lg shadow-emerald-500/20 active:scale-[0.99]"
            >
              Return to Seller Portal
            </button>
          </div>
        ) : (
          <>
            <div>
              <p className="text-xs uppercase tracking-widest text-emerald-400 font-semibold">
                Seller Earnings Payout
              </p>
              <h1 className="text-3xl sm:text-4xl font-display font-bold text-white mt-1">
                Request Earnings Payout
              </h1>
              <p className="text-sm text-[#9CA3AF] mt-1.5">
                Withdraw matured sales profits directly to your registered mobile money phone number or bank account.
              </p>
            </div>

            {/* Balance Overview Card */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-[radial-gradient(ellipse_at_top_right,#1E2A22,#13161F)] border border-emerald-500/30 space-y-1">
                <span className="text-xs text-[#9CA3AF]">Withdrawable Balance (After 24h Escrow)</span>
                <p className="text-3xl font-bold font-mono-nums text-emerald-400 tabular-nums">
                  ${safeBalance.toFixed(2)}{' '}
                  <span className="text-xs text-[#9CA3AF] font-normal">USD</span>
                </p>
                <p className="text-xs font-mono-nums text-[#9CA3AF] tabular-nums">
                  ≈ {Math.round(safeBalance * USD_TO_TZS_RATE).toLocaleString()} TZS
                  {escrowHoldUsd > 0 && ` · $${escrowHoldUsd.toFixed(2)} in 24h hold`}
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#13161F] border border-white/10 space-y-1">
                <span className="text-xs text-[#9CA3AF]">Exchange Rate &amp; Payout Policy</span>
                <p className="text-lg font-bold font-mono-nums text-white">
                  1 USD = {USD_TO_TZS_RATE.toLocaleString()} TZS
                </p>
                <p className="text-xs text-[#9CA3AF] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  {autoPayoutEnabled
                    ? 'Auto-Payout Enabled · Instant approval on submit'
                    : 'Admin Approval Required before transfer is sent'}
                </p>
              </div>
            </div>

            {belowMinBalance && (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Minimum payout threshold is <strong>${minPayout}.00 USD</strong> ({(minPayout * USD_TO_TZS_RATE).toLocaleString()} TZS). Orders enter your withdrawable balance 24 hours after purchase once the buyer refund window clears.
                </span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Method Selection */}
              <div className="space-y-3">
                <label className="block text-xs font-semibold text-[#D1D5DB] uppercase tracking-wider">
                  Select Payout Gateway
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* M-Pesa */}
                  <button
                    type="button"
                    onClick={() => setMethod('mpesa')}
                    className={`p-4 rounded-2xl border text-left transition-all relative ${
                      method === 'mpesa'
                        ? 'bg-red-950/30 border-red-500/70 shadow-lg shadow-red-500/10'
                        : 'bg-[#13161F] border-white/10 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-9 h-9 rounded-xl bg-red-600 flex items-center justify-center text-white font-bold text-xs shadow-md">
                        M
                      </div>
                      {method === 'mpesa' && (
                        <span className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-sm" />
                      )}
                    </div>
                    <p className="font-semibold text-sm text-white">M-Pesa</p>
                    <p className="text-[11px] text-[#9CA3AF] mt-0.5">Vodacom / Safaricom</p>
                  </button>

                  {/* Airtel Money */}
                  <button
                    type="button"
                    onClick={() => setMethod('airtel')}
                    className={`p-4 rounded-2xl border text-left transition-all relative ${
                      method === 'airtel'
                        ? 'bg-red-900/30 border-red-400 shadow-lg shadow-red-400/10'
                        : 'bg-[#13161F] border-white/10 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-9 h-9 rounded-xl bg-red-500 flex items-center justify-center text-white font-bold text-xs shadow-md">
                        A
                      </div>
                      {method === 'airtel' && (
                        <span className="w-2.5 h-2.5 rounded-full bg-red-400 shadow-sm" />
                      )}
                    </div>
                    <p className="font-semibold text-sm text-white">Airtel Money</p>
                    <p className="text-[11px] text-[#9CA3AF] mt-0.5">Instant push credit</p>
                  </button>

                  {/* Bank Transfer */}
                  <button
                    type="button"
                    onClick={() => setMethod('bank')}
                    className={`p-4 rounded-2xl border text-left transition-all relative ${
                      method === 'bank'
                        ? 'bg-emerald-950/30 border-emerald-500/70 shadow-lg shadow-emerald-500/10'
                        : 'bg-[#13161F] border-white/10 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center text-white font-bold text-xs shadow-md">
                        <Building2 className="w-4 h-4" />
                      </div>
                      {method === 'bank' && (
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-sm" />
                      )}
                    </div>
                    <p className="font-semibold text-sm text-white">Bank Wire</p>
                    <p className="text-[11px] text-[#9CA3AF] mt-0.5">CRDB, NMB, Equity</p>
                  </button>
                </div>
              </div>

              {/* Amount Inputs */}
              <div className="p-5 rounded-2xl bg-[#13161F] border border-white/10 space-y-4">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#D1D5DB] uppercase tracking-wider">
                    Payout Amount (USD)
                  </label>
                  <div className="flex items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setQuickAmount(0.25)}
                      className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[#9CA3AF] hover:text-white transition-colors"
                    >
                      25%
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickAmount(0.5)}
                      className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[#9CA3AF] hover:text-white transition-colors"
                    >
                      50%
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickAmount(1)}
                      className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 transition-colors font-medium"
                    >
                      Max 100%
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#9CA3AF]">
                    <DollarSign className="w-5 h-5" />
                  </div>
                  <input
                    type="number"
                    min={minPayout}
                    step={1}
                    required
                    value={amountUsd}
                    onChange={(e) => setAmountUsd(Number(e.target.value))}
                    className="w-full pl-10 pr-32 py-3 bg-[#0D0F14] border border-white/10 focus:border-emerald-500 rounded-xl text-lg font-mono-nums text-white outline-none"
                  />
                  <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-xs font-mono-nums text-[#9CA3AF]">
                    ≈ {amountTzs.toLocaleString()} TZS
                  </div>
                </div>

                {isOverBalance && (
                  <p className="text-xs text-red-400 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Amount exceeds available balance.
                  </p>
                )}
              </div>

              {/* Destination Details */}
              <div className="p-5 rounded-2xl bg-[#13161F] border border-white/10 space-y-4">
                <h3 className="text-xs font-semibold text-[#D1D5DB] uppercase tracking-wider">
                  Disbursement Destination Details
                </h3>

                {(method === 'mpesa' || method === 'airtel') && (
                  <div className="space-y-4">
                    <label className="block text-xs text-[#9CA3AF]">
                      {method === 'mpesa' ? 'Vodacom M-Pesa' : 'Airtel Money'} Phone Number
                      <div className="relative mt-1">
                        <Phone className="w-4 h-4 absolute left-3.5 top-3.5 text-[#9CA3AF]" />
                        <input
                          type="text"
                          required
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          placeholder="+255 754 123 456"
                          className="w-full pl-10 pr-4 py-2.5 bg-[#0D0F14] border border-white/10 focus:border-emerald-500 rounded-xl text-sm font-mono-nums text-white outline-none"
                        />
                      </div>
                    </label>

                    <label className="block text-xs text-[#9CA3AF]">
                      Account Holder Full Legal Name
                      <input
                        type="text"
                        required
                        value={accountName}
                        onChange={(e) => setAccountName(e.target.value)}
                        placeholder="John Doe"
                        className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F14] border border-white/10 focus:border-emerald-500 rounded-xl text-sm text-white outline-none"
                      />
                    </label>
                  </div>
                )}

                {method === 'bank' && (
                  <div className="space-y-4">
                    <div className="block text-xs text-[#9CA3AF]">
                      <span className="block mb-1">Bank Name</span>
                      <CustomSelect
                        value={bankName}
                        onChange={(val) => setBankName(val)}
                        accent="emerald"
                        searchable
                        triggerClassName="bg-[#0D0F14] border-white/10 rounded-xl px-3.5 py-2.5 text-sm"
                        options={[
                          { value: 'CRDB Bank', label: 'CRDB Bank Tanzania' },
                          { value: 'NMB Bank', label: 'NMB Bank Plc' },
                          { value: 'Equity Bank', label: 'Equity Bank Tanzania' },
                          { value: 'Standard Chartered', label: 'Standard Chartered Bank' },
                          { value: 'Stanbic Bank', label: 'Stanbic Bank Tanzania' },
                          { value: 'Exim Bank', label: 'Exim Bank Tanzania' },
                        ]}
                      />
                    </div>

                    <label className="block text-xs text-[#9CA3AF]">
                      Account Number
                      <input
                        type="text"
                        required
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        placeholder="0150XXXXXXXXXX"
                        className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F14] border border-white/10 focus:border-emerald-500 rounded-xl text-sm font-mono-nums text-white outline-none"
                      />
                    </label>

                    <label className="block text-xs text-[#9CA3AF]">
                      Account Holder Name
                      <input
                        type="text"
                        required
                        value={accountName}
                        onChange={(e) => setAccountName(e.target.value)}
                        placeholder="Legal account name"
                        className="mt-1 w-full px-3.5 py-2.5 bg-[#0D0F14] border border-white/10 focus:border-emerald-500 rounded-xl text-sm text-white outline-none"
                      />
                    </label>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/25 text-red-400 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || belowMinBalance || isOverBalance}
                className="w-full py-4 px-6 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-[#090A0F] font-bold text-sm transition-all shadow-xl shadow-emerald-500/20 active:scale-[0.99] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Processing Payout Request…</span>
                  </>
                ) : (
                  <>
                    <span>
                      {autoPayoutEnabled
                        ? `Withdraw $${amountUsd.toFixed(2)} USD (${amountTzs.toLocaleString()} TZS) Now`
                        : `Submit Payout Request ($${amountUsd.toFixed(2)} USD)`}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
