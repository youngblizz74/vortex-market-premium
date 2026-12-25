import React from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  DollarSign,
  RefreshCw,
  ShieldCheck,
  XCircle,
  Zap,
} from 'lucide-react';
import type { SellerPayout } from '../../types/marketplace';
import { usePreferences } from '../../contexts/PreferencesContext';
import { USD_TO_TZS_RATE } from '../../lib/payoutService';

interface PayoutLedgerProps {
  payouts: SellerPayout[];
  availableBalanceUsd?: number;
  escrowHoldUsd?: number;
  autoPayoutEnabled?: boolean;
  onRequestNewPayout: () => void;
  canRequest: boolean;
}

export function PayoutLedger({
  payouts,
  availableBalanceUsd = 0,
  escrowHoldUsd = 0,
  autoPayoutEnabled = false,
  onRequestNewPayout,
  canRequest,
}: PayoutLedgerProps) {
  const { formatPrice, currency } = usePreferences();
  const getStatusBadge = (p: SellerPayout) => {
    switch (p.status) {
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 className="w-3 h-3" />
            {p.autoApproved ? 'Auto-Approved' : 'Completed'}
          </span>
        );
      case 'processing':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-blue-500/15 text-blue-400 border border-blue-500/30">
            <RefreshCw className="w-3 h-3 animate-spin" />
            Processing
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-red-500/15 text-red-400 border border-red-500/30">
            <XCircle className="w-3 h-3" />
            Rejected
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
            <Clock className="w-3 h-3" />
            Waiting Admin
          </span>
        );
    }
  };

  const getMethodBadge = (p: SellerPayout) => {
    if (p.payoutMethod === 'mpesa') {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-red-400 font-semibold font-mono">
          <span className="w-2 h-2 rounded-full bg-red-500" />
          M-Pesa
        </span>
      );
    }
    if (p.payoutMethod === 'airtel') {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-red-400 font-semibold font-mono">
          <span className="w-2 h-2 rounded-full bg-red-400" />
          Airtel Money
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-semibold font-mono">
        <Building2 className="w-3 h-3" />
        {p.bankName || 'Bank'}
      </span>
    );
  };

  const formatDate = (raw: unknown) => {
    const ts = raw as any;
    const ms = ts?.toMillis?.() || (ts instanceof Date ? ts.getTime() : typeof ts === 'number' ? ts : 0);
    if (!ms) return 'Recent';
    return new Date(ms).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="rounded-2xl bg-[#141416] border border-white/[0.08] p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-white">Payout Disbursements Ledger</h3>
            {autoPayoutEnabled ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300">
                <Zap className="w-3 h-3" />
                Auto-Payout Enabled
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold text-amber-300">
                <Clock className="w-3 h-3" />
                Admin Approval Required
              </span>
            )}
          </div>
          <p className="text-xs text-[#8E8E93] flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
            <span>
              Withdrawable:{' '}
              <strong className="text-emerald-400 font-mono">
                {formatPrice(availableBalanceUsd)}
              </strong>
              {currency !== 'TZS' && (
                <span className="text-[#9CA3AF] ml-1">
                  ({Math.round(availableBalanceUsd * USD_TO_TZS_RATE).toLocaleString()} TZS)
                </span>
              )}
            </span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-blue-400" />
              24h Escrow Hold:{' '}
              <strong className="text-blue-300 font-mono">
                {formatPrice(escrowHoldUsd)}
              </strong>
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={onRequestNewPayout}
          disabled={!canRequest}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090A0F] transition-all shadow-lg shadow-emerald-500/20 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed self-start sm:self-center"
        >
          <DollarSign className="w-3.5 h-3.5" />
          Request New Payout
        </button>
      </div>

      {payouts.length === 0 ? (
        <div className="p-8 rounded-xl bg-black/35 border border-white/[0.05] text-center space-y-2">
          <Clock className="w-5 h-5 text-[#6E6E73] mx-auto" />
          <p className="text-xs text-[#9CA3AF]">
            No payout requests recorded yet. Earnings become withdrawable 24 hours after purchase once the buyer escrow period clears.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-white/10 text-[11px] font-semibold text-[#8E8E93] uppercase tracking-wider">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Reference</th>
                <th className="py-2.5 px-3">Method</th>
                <th className="py-2.5 px-3">Recipient Account</th>
                <th className="py-2.5 px-3 text-right">Amount (USD)</th>
                <th className="py-2.5 px-3 text-right">TZS Equivalent</th>
                <th className="py-2.5 px-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs text-[#D1D5DB]">
              {payouts.map((p) => (
                <tr key={p.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-3 px-3 text-[#9CA3AF] whitespace-nowrap">
                    {formatDate(p.createdAt)}
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-white">
                    <span className="block">{p.transactionRef || p.id.slice(0, 16)}</span>
                    {p.rejectionReason && (
                      <span className="block text-[10px] text-red-400 font-sans mt-0.5 max-w-[180px] truncate">
                        {p.rejectionReason}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {getMethodBadge(p)}
                  </td>
                  <td className="py-3 px-3 font-mono text-white/90">
                    {p.phoneNumber || p.accountNumber || '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                    ${p.amountUsd.toFixed(2)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-[#9CA3AF] tabular-nums">
                    {p.amountTzs.toLocaleString()} TZS
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    {getStatusBadge(p)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

