import React, { useState } from 'react';
import {
  ArrowLeft,
  Store,
  ShieldAlert,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Settings,
  FileText,
  MessageSquare,
  DollarSign,
  TrendingUp,
  Percent,
  Download,
  Zap,
} from 'lucide-react';
import type { AppEntry, DeveloperProfile, UserPrivate } from '../../types/marketplace';
import { formatMoney, type CurrencyCode } from '../../lib/platformSettings';

interface SellerManagementModalProps {
  seller: UserPrivate | null;
  sellerApps: AppEntry[];
  open: boolean;
  currencyCode?: CurrencyCode;
  onClose: () => void;
  onUpdateCommission: (sellerId: string, commissionPercent: number) => Promise<void>;
  onUpdateAppStatus: (appId: string, status: 'approved' | 'pending' | 'suspended') => Promise<void>;
  onDeleteApp: (appId: string) => Promise<void>;
}

export function SellerManagementModal({
  seller,
  sellerApps,
  open,
  currencyCode = 'USD',
  onClose,
  onUpdateCommission,
  onUpdateAppStatus,
  onDeleteApp,
}: SellerManagementModalProps) {
  const [commission, setCommission] = useState('15');
  const [savingComm, setSavingComm] = useState(false);
  const [successNotice, setSuccessNotice] = useState('');

  if (!open || !seller) return null;

  const totalDownloads = sellerApps.reduce((s, a) => s + (a.downloadCount || 0), 0);
  const estimatedRevenue = sellerApps.reduce((s, a) => s + (a.priceUsd || 0) * (a.downloadCount || 0), 0);
  const flaggedApps = sellerApps.filter((a) => a.status === 'suspended');

  const handleSaveCommission = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingComm(true);
    try {
      await onUpdateCommission(seller.uid, Number(commission));
      setSuccessNotice('Commission percentage updated successfully!');
      setTimeout(() => setSuccessNotice(''), 2000);
    } catch (err) {
      console.error(err);
    } finally {
      setSavingComm(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0D0F13] overflow-y-auto flex flex-col text-[#F3F4F6]">
      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-[#0D0F13]/95 backdrop-blur-md border-b border-white/10">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 text-blue-400" />
              <span>Back to Users</span>
            </button>
            <div className="h-4 w-px bg-white/15 hidden sm:block" />
            <div className="flex items-center gap-2">
              <span className="font-bold text-white text-sm sm:text-base truncate">
                Seller — {seller.displayName}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Full Page Canvas */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6">
        {/* Performance Overview Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-1 min-w-0">
            <p className="text-[10px] text-[#9CA3AF] uppercase font-bold flex items-center gap-1.5 truncate">
              <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              Published Products
            </p>
            <p className="text-2xl font-bold text-white font-mono-nums">{sellerApps.length}</p>
          </div>

          <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-1 min-w-0">
            <p className="text-[10px] text-[#9CA3AF] uppercase font-bold flex items-center gap-1.5 truncate">
              <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              Total App Downloads
            </p>
            <p className="text-2xl font-bold text-emerald-400 font-mono-nums">{totalDownloads}</p>
          </div>

          <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-1 min-w-0">
            <p className="text-[10px] text-[#9CA3AF] uppercase font-bold flex items-center gap-1.5 truncate">
              <DollarSign className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              Estimated Sales
            </p>
            <p className="text-xl sm:text-2xl font-bold text-white font-mono-nums truncate">
              {formatMoney(estimatedRevenue, currencyCode)}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-1 min-w-0">
            <p className="text-[10px] text-[#9CA3AF] uppercase font-bold flex items-center gap-1.5 truncate">
              <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
              Flagged Products
            </p>
            <p className="text-2xl font-bold text-red-400 font-mono-nums">{flaggedApps.length}</p>
          </div>
        </div>

        {/* Commission Configuration Form */}
        <div className="p-5 sm:p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4 shadow-xl">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Percent className="w-4 h-4 text-blue-400 shrink-0" />
                Platform Commission Configuration
              </h3>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                Set custom revenue share percentage deducted by the platform per sale for this seller
              </p>
            </div>
          </div>

          {successNotice && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {successNotice}
            </div>
          )}

          <form onSubmit={handleSaveCommission} className="flex flex-col sm:flex-row items-end gap-4 pt-2">
            <div className="flex-1 w-full">
              <label className="block text-xs font-semibold text-[#9CA3AF] mb-1">
                Platform Share (%) per sale
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={commission}
                onChange={(e) => setCommission(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-blue-500 outline-none font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={savingComm}
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors shadow-lg shrink-0"
            >
              Update Commission
            </button>
          </form>
        </div>

        {/* Seller APKs Review List */}
        <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4 shadow-xl">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">
              Seller Published Products ({sellerApps.length})
            </h3>
          </div>

          {sellerApps.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#9CA3AF] rounded-xl bg-[#1C2029]">
              No published apps found for this seller.
            </p>
          ) : (
            <div className="space-y-3">
              {sellerApps.map((app) => (
                <div
                  key={app.id}
                  className="p-4 rounded-xl bg-[#1C2029] border border-white/5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex items-center gap-3.5">
                    {app.iconUrl ? (
                      <img src={app.iconUrl} alt={app.title} className="w-12 h-12 rounded-xl object-cover shrink-0" />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-gray-800 flex items-center justify-center shrink-0">
                        <FileText className="w-6 h-6 text-blue-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{app.title}</p>
                      <p className="text-xs text-[#9CA3AF] mt-0.5">
                        Price: {formatMoney(app.priceUsd || 0, currencyCode)} · Downloads: {app.downloadCount || 0} · Status:{' '}
                        <span
                          className={`font-bold uppercase ${
                            app.status === 'approved' ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {app.status}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAppStatus(app.id, app.status === 'approved' ? 'suspended' : 'approved')
                      }
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                        app.status === 'approved'
                          ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
                      }`}
                    >
                      {app.status === 'approved' ? 'Suspend' : 'Activate'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteApp(app.id)}
                      className="p-2 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-colors"
                      title="Delete APK"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
