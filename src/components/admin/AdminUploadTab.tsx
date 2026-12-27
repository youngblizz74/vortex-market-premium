import React, { useState } from 'react';
import { UploadCloud, FileText, Settings, Edit3, Trash2, ShieldCheck, Download, Award, Store, ChevronDown } from 'lucide-react';
import type { AppEntry } from '../../types/marketplace';
import { formatDate } from '../../lib/format';
import { formatMoney, type CurrencyCode } from '../../lib/platformSettings';
import { formatAppDisplayPrice, getAppPricing } from '../../lib/rewards';
import { AppIcon } from '../AppIcon';

interface AdminUploadTabProps {
  allApps: AppEntry[];
  currencyCode: CurrencyCode;
  onOpenUploadTower: () => void;
  onOpenApkEditor: (app: AppEntry) => void;
  onOpenHealthAnalysis: (app: AppEntry) => void;
  onUpdateAppStatus: (appId: string, status: 'approved' | 'pending' | 'suspended') => Promise<void>;
  onDeleteApp: (appId: string) => Promise<void>;
}

export function AdminUploadTab({
  allApps,
  currencyCode,
  onOpenUploadTower,
  onOpenApkEditor,
  onOpenHealthAnalysis,
  onUpdateAppStatus,
  onDeleteApp,
}: AdminUploadTabProps) {
  const [activeDropdownAppId, setActiveDropdownAppId] = useState<string | null>(null);

  const verifiedApks = allApps.filter((a) => a.status === 'approved').length;
  const activeApks = allApps.filter((a) => a.status === 'approved').length;
  const inactiveApks = allApps.filter((a) => a.status !== 'approved').length;
  const totalSellers = new Set(allApps.map((a) => a.developerId)).size;
  const topPurchased = [...allApps].sort((a, b) => (b.downloadCount || 0) - (a.downloadCount || 0)).slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Cards: Total Verified, Active, Inactive, Total Sellers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF] truncate">Verified APKs</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{verifiedApks}</p>
        </div>
        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF] truncate">Active APKs</span>
            <FileText className="w-4 h-4 text-blue-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{activeApks}</p>
        </div>
        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF] truncate">Inactive / Pending</span>
            <FileText className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{inactiveApks}</p>
        </div>
        <div className="p-4 rounded-xl bg-[#13161D] border border-white/10 space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF] truncate">Total Sellers</span>
            <Store className="w-4 h-4 text-purple-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono-nums">{totalSellers}</p>
        </div>
      </div>

      {/* Top 3 Purchased Products */}
      <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-3">
        <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-400 shrink-0" />
          Top 3 Best-Selling Products
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {topPurchased.map((app, index) => (
            <div key={app.id} className="p-3.5 rounded-xl bg-[#1C2029] border border-white/5 flex items-center gap-3 min-w-0">
              <span className="w-7 h-7 rounded-full bg-amber-400/15 border border-amber-400/30 flex items-center justify-center font-bold text-amber-400 text-xs shrink-0">
                #{index + 1}
              </span>
              <AppIcon appId={app.id} title={app.title} iconUrl={app.iconUrl} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">{app.title}</p>
                <div className="text-[10px] text-[#9CA3AF] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <Download className="w-3 h-3 text-emerald-400 shrink-0" />
                    <span>{app.downloadCount || 0} downloads</span>
                  </span>
                  {app.priceUsd ? (
                    <span className="text-amber-300 font-mono whitespace-nowrap">
                      · {formatAppDisplayPrice(app, currencyCode, (usd) => formatMoney(usd, currencyCode))}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add Product Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-white">All Applications & APKs ({allApps.length})</h3>
        <button
          type="button"
          onClick={onOpenUploadTower}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-colors shadow-lg whitespace-nowrap shrink-0"
        >
          <UploadCloud className="w-4 h-4 shrink-0" />
          Add Product
        </button>
      </div>

      {/* APKs Table */}
      <div className="rounded-2xl bg-[#13161D] border border-white/15 overflow-hidden shadow-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-white/10 bg-[#161922] text-[11px] font-semibold text-[#9CA3AF] uppercase tracking-wider">
                <th className="py-3 px-4">APK ID</th>
                <th className="py-3 px-4">APK Name</th>
                <th className="py-3 px-4">Price</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Downloads</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs text-[#D1D5DB]">
              {allApps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#9CA3AF]">
                    No APKs uploaded yet.
                  </td>
                </tr>
              ) : (
                allApps.map((app) => {
                  const isAdminApp = app.developerId === 'admin' || !app.developerId;
                  const isDropdownOpen = activeDropdownAppId === app.id;
                  const resolvedPrice = getAppPricing(app);

                  return (
                    <tr
                      key={app.id}
                      className={`hover:bg-white/[0.02] transition-colors border-l-4 ${
                        isAdminApp ? 'border-l-emerald-500' : 'border-l-blue-500'
                      }`}
                    >
                      <td className="py-3.5 px-4 font-mono text-amber-300 font-bold whitespace-nowrap">
                        {app.id.slice(0, 8)}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-white whitespace-nowrap max-w-[260px]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AppIcon appId={app.id} title={app.title} iconUrl={app.iconUrl} size="sm" className="!w-8 !h-8 !rounded-lg" />
                          <span className="truncate block">{app.title}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono">
                        {resolvedPrice.type === 'free' ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-bold">
                            FREE
                          </span>
                        ) : resolvedPrice.type === 'token' ? (
                          <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 text-[10px] font-bold">
                            {resolvedPrice.tokenPrice} VTX
                          </span>
                        ) : (
                          <span className="text-amber-300 font-semibold">
                            {formatAppDisplayPrice(app, currencyCode, (usd) => formatMoney(usd, currencyCode), {
                              overrideUsd: resolvedPrice.priceUsd,
                            })}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[#9CA3AF] whitespace-nowrap">
                        {formatDate(app.createdAt || Date.now())}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-emerald-400 font-bold whitespace-nowrap">
                        {app.downloadCount || 0}
                      </td>
                      <td className="py-3.5 px-4 relative whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setActiveDropdownAppId(isDropdownOpen ? null : app.id)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors whitespace-nowrap ${
                            app.status === 'approved'
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : app.status === 'suspended'
                                ? 'bg-red-500/15 text-red-300 border border-red-500/30'
                                : 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                          }`}
                        >
                          <span>{app.status.toUpperCase()}</span>
                          <ChevronDown className="w-3 h-3 shrink-0" />
                        </button>

                        {isDropdownOpen && (
                          <div className="absolute right-4 sm:left-4 sm:right-auto top-11 z-30 w-44 rounded-xl bg-[#1C2029] border border-white/15 shadow-2xl p-1.5 space-y-1">
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateAppStatus(app.id, 'approved');
                                setActiveDropdownAppId(null);
                              }}
                              className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-emerald-400 hover:bg-emerald-500/15 transition-colors"
                            >
                              Activate (Live)
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateAppStatus(app.id, 'suspended');
                                setActiveDropdownAppId(null);
                              }}
                              className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-red-400 hover:bg-red-500/15 transition-colors"
                            >
                              Suspend
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateAppStatus(app.id, 'pending');
                                setActiveDropdownAppId(null);
                              }}
                              className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-blue-400 hover:bg-blue-500/15 transition-colors"
                            >
                              Move to Pending
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteApp(app.id);
                                setActiveDropdownAppId(null);
                              }}
                              className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-red-500 hover:bg-red-500/20 transition-colors border-t border-white/5"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenHealthAnalysis(app)}
                            className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 transition-colors"
                            title="APK Health Analysis"
                          >
                            <Settings className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenApkEditor(app)}
                            className="p-1.5 rounded-lg bg-blue-500/15 text-blue-400 hover:bg-blue-500/25 transition-colors"
                            title="Edit APK"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteApp(app.id)}
                            className="p-1.5 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-colors"
                            title="Delete APK"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
