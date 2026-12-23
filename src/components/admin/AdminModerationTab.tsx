import React, { useMemo, useState } from 'react';
import {
  ShieldAlert,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Ban,
  Clock,
  Flag,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import type { AppEntry, RefundRequest, ReportItem } from '../../types/marketplace';
import { formatMoney, type CurrencyCode } from '../../lib/platformSettings';

interface AdminModerationTabProps {
  reports: ReportItem[];
  refundRequests: RefundRequest[];
  allApps: AppEntry[];
  currencyCode: CurrencyCode;
  onResolveRefund: (request: RefundRequest, decision: 'approved' | 'rejected', adminNote: string) => Promise<void>;
  onResolveReport: (report: ReportItem, status: 'resolved' | 'dismissed') => Promise<void>;
  onSuspendApp: (appId: string) => Promise<void>;
}

function toTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (val instanceof Date) return val.getTime();
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function formatElapsed(ms: number): string {
  if (!ms) return 'Recently';
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function AdminModerationTab({
  reports,
  refundRequests,
  allApps,
  currencyCode,
  onResolveRefund,
  onResolveReport,
  onSuspendApp,
}: AdminModerationTabProps) {
  const [section, setSection] = useState<'refunds' | 'reports'>('refunds');
  const [refundFilter, setRefundFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [reportFilter, setReportFilter] = useState<'all' | 'open' | 'resolved' | 'dismissed'>('open');
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  const pendingRefundCount = refundRequests.filter((r) => r.status === 'pending').length;
  const openReportCount = reports.filter((r) => r.status === 'open').length;

  const sortedRefunds = useMemo(() => {
    return [...refundRequests]
      .filter((r) => refundFilter === 'all' || r.status === refundFilter)
      .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
  }, [refundFilter, refundRequests]);

  const sortedReports = useMemo(() => {
    return [...reports]
      .filter((r) => reportFilter === 'all' || r.status === reportFilter)
      .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
  }, [reportFilter, reports]);

  const appById = useMemo(() => {
    const map = new Map<string, AppEntry>();
    for (const a of allApps) map.set(a.id, a);
    return map;
  }, [allApps]);

  const handleRefundDecision = async (req: RefundRequest, decision: 'approved' | 'rejected') => {
    setBusyId(req.id);
    setFeedback('');
    try {
      await onResolveRefund(req, decision, adminNotes[req.id] || '');
      setFeedback(
        decision === 'approved'
          ? `Refund ${req.id} approved — order marked refunded and buyer notified.`
          : `Refund ${req.id} declined — buyer notified.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReportDecision = async (report: ReportItem, status: 'resolved' | 'dismissed') => {
    setBusyId(report.id);
    setFeedback('');
    try {
      await onResolveReport(report, status);
      setFeedback(`Report ${report.id} marked as ${status}.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleSuspendFromReport = async (report: ReportItem) => {
    if (!report.appId) return;
    setBusyId(`suspend-${report.id}`);
    setFeedback('');
    try {
      await onSuspendApp(report.appId);
      await onResolveReport(report, 'resolved');
      setFeedback(`App suspended and report ${report.id} resolved.`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary Header Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-[#9CA3AF]">Pending 24h Refunds</span>
            <RotateCcw className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{pendingRefundCount}</p>
          <p className="text-[11px] text-[#9CA3AF]">
            Escrow protection requests awaiting review
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-[#9CA3AF]">Open Safety Reports</span>
            <ShieldAlert className="w-4 h-4 text-red-400" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{openReportCount}</p>
          <p className="text-[11px] text-[#9CA3AF]">
            Broken app, malware & policy flags from buyers
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-[#9CA3AF]">Total Moderated Cases</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">
            {refundRequests.length + reports.length}
          </p>
          <p className="text-[11px] text-emerald-400">
            Email & in-app alerts sent on resolution
          </p>
        </div>
      </div>

      {/* Sub-navigation Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#13161D] border border-white/10">
          <button
            type="button"
            onClick={() => setSection('refunds')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
              section === 'refunds'
                ? 'bg-emerald-500 text-[#0D0F13]'
                : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            24h Escrow Refunds ({pendingRefundCount})
          </button>
          <button
            type="button"
            onClick={() => setSection('reports')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
              section === 'reports'
                ? 'bg-emerald-500 text-[#0D0F13]'
                : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            Buyer Safety Reports ({openReportCount})
          </button>
        </div>

        {section === 'refunds' ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {(['pending', 'approved', 'rejected', 'all'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setRefundFilter(status)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border capitalize transition-colors ${
                  refundFilter === status
                    ? 'bg-amber-400/15 text-amber-300 border-amber-400/35'
                    : 'bg-[#13161D] text-[#9CA3AF] border-white/10 hover:text-white'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {(['open', 'resolved', 'dismissed', 'all'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setReportFilter(status)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border capitalize transition-colors ${
                  reportFilter === status
                    ? 'bg-red-500/15 text-red-300 border-red-500/35'
                    : 'bg-[#13161D] text-[#9CA3AF] border-white/10 hover:text-white'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        )}
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 font-medium">
          {feedback}
        </div>
      )}

      {/* Refunds Queue */}
      {section === 'refunds' && (
        <div className="space-y-3">
          {sortedRefunds.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#13161D] border border-white/10 text-center space-y-2">
              <RotateCcw className="w-8 h-8 text-[#6B7280] mx-auto" />
              <p className="text-sm font-semibold text-white">No refund requests in this queue</p>
              <p className="text-xs text-[#9CA3AF]">
                24-hour buyer escrow refund claims will appear here for moderation.
              </p>
            </div>
          ) : (
            sortedRefunds.map((req) => {
              const isPending = req.status === 'pending';
              const isBusy = busyId === req.id;
              const createdMs = toTimestampMs(req.createdAt) || req.orderCreatedAtMs;
              return (
                <div
                  key={req.id}
                  className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-4"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white">{req.appTitle}</span>
                        <span className="font-mono text-xs font-bold text-emerald-400">
                          {formatMoney(req.amountUsd, currencyCode)}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border ${
                            req.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                              : req.status === 'rejected'
                                ? 'bg-red-500/15 text-red-300 border-red-500/35'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#9CA3AF]">
                        <span>Buyer: <strong className="text-white">{req.buyerEmail}</strong></span>
                        <span className="font-mono">Order: {req.orderId}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatElapsed(createdMs)}
                        </span>
                      </div>
                      <p className="text-xs text-amber-300 font-semibold capitalize">
                        Reason: {req.reason.replace(/_/g, ' ')}
                      </p>
                      <p className="text-xs text-[#D1D5DB] leading-relaxed bg-[#0D0F13] border border-white/[0.06] rounded-xl p-3">
                        {req.details}
                      </p>
                      {req.adminNote && !isPending && (
                        <p className="text-[11px] text-[#9CA3AF]">
                          Admin note: <span className="text-white">{req.adminNote}</span>
                        </p>
                      )}
                    </div>

                    {isPending && (
                      <div className="w-full lg:w-72 shrink-0 space-y-2.5">
                        <input
                          type="text"
                          value={adminNotes[req.id] || ''}
                          onChange={(e) =>
                            setAdminNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder="Optional resolution note for buyer..."
                          className="w-full px-3 py-2 rounded-xl bg-[#0D0F13] border border-white/10 focus:border-emerald-400 text-xs text-white placeholder-[#6B7280] outline-none"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRefundDecision(req, 'approved')}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors disabled:opacity-60"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            Approve Refund
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRefundDecision(req, 'rejected')}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-bold transition-colors disabled:opacity-60"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Safety Reports Queue */}
      {section === 'reports' && (
        <div className="space-y-3">
          {sortedReports.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#13161D] border border-white/10 text-center space-y-2">
              <Flag className="w-8 h-8 text-[#6B7280] mx-auto" />
              <p className="text-sm font-semibold text-white">No safety reports in this queue</p>
              <p className="text-xs text-[#9CA3AF]">
                Buyer reports for broken builds, malware, or copyright issues will appear here.
              </p>
            </div>
          ) : (
            sortedReports.map((report) => {
              const targetApp = report.appId ? appById.get(report.appId) : undefined;
              const isOpen = report.status === 'open';
              const isBrokenOrMalware = report.reason === 'broken' || report.reason === 'malware';
              const isBusy = busyId === report.id || busyId === `suspend-${report.id}`;

              return (
                <div
                  key={report.id}
                  className="p-5 rounded-2xl bg-[#13161D] border border-white/10 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                          isBrokenOrMalware
                            ? 'bg-red-500/15 text-red-300 border-red-500/35'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" />
                        {report.reason}
                      </span>
                      <span className="text-sm font-bold text-white">
                        {report.appTitle || targetApp?.title || report.targetId}
                      </span>
                      <span className="text-[11px] font-mono text-[#9CA3AF]">
                        ({report.targetType})
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border ${
                          report.status === 'resolved'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                            : report.status === 'dismissed'
                              ? 'bg-white/5 text-[#9CA3AF] border-white/15'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                        }`}
                      >
                        {report.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#9CA3AF]">
                      <span className="font-mono">Reporter: {report.reporterUid}</span>
                      <span>{formatElapsed(toTimestampMs(report.createdAt))}</span>
                      {targetApp && (
                        <span>
                          App status: <strong className="text-white uppercase">{targetApp.status}</strong>
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#D1D5DB] leading-relaxed bg-[#0D0F13] border border-white/[0.06] rounded-xl p-3">
                      {report.details}
                    </p>
                  </div>

                  {isOpen && (
                    <div className="flex flex-wrap lg:flex-col items-stretch gap-2 shrink-0 lg:w-44">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReportDecision(report, 'resolved')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Resolved
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReportDecision(report, 'dismissed')}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-[#D1D5DB] text-xs font-semibold transition-colors disabled:opacity-60"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Dismiss
                      </button>
                      {report.targetType === 'app' &&
                        report.appId &&
                        targetApp &&
                        targetApp.status !== 'suspended' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSuspendFromReport(report)}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-bold transition-colors disabled:opacity-60"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Suspend App
                          </button>
                        )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
