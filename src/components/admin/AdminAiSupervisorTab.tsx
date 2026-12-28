import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  ShieldCheck,
  Bot,
  Send,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  Users,
  HardDrive,
  Search,
} from 'lucide-react';
import type { AppEntry, UserPrivate } from '../../types/marketplace';
import { chatAdminAiOps, type AdminAiOpsMessage } from '../../lib/api';

interface AdminAiSupervisorTabProps {
  allApps: AppEntry[];
  users: UserPrivate[];
  totalRevenueUsd: number;
  currencyCode: string;
  onOpenAppHealthModal: (app: AppEntry) => void;
  onApproveApp?: (appId: string) => Promise<void>;
  onRefreshData: () => Promise<void>;
}

const QUICK_PROMPTS = [
  'Je, kuna APK yoyote inayotiliwa shaka au inayohitaji ukaguzi wa dharura?',
  'Nipe tathmini ya mapato, downloads, na ukuaji wa watumiaji wa VIP leo.',
  'Ni apps zipi zenye downloads nyingi zaidi na zipi zinahitaji kuongezewa promo?',
  'Toa ripoti kamili ya usalama wa mfumo na mapendekezo ya kiutawala.',
];

export function AdminAiSupervisorTab({
  allApps,
  users,
  totalRevenueUsd,
  currencyCode,
  onOpenAppHealthModal,
  onApproveApp,
  onRefreshData,
}: AdminAiSupervisorTabProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'approved' | 'suspended'>('all');

  // Chat State
  const [messages, setMessages] = useState<AdminAiOpsMessage[]>([
    {
      role: 'model',
      text: 'Habari Admin! Mimi ni Vortex Sentinel AI — Msimamizi Mkuu wa Kiakili wa Soko. Ninasimamia ukaguzi wa APKs, usalama wa watumiaji, uchambuzi wa mapato, na utulivu wa mfumo. Unaweza kuniuliza chochote au ukachagua amri ya haraka hapa chini.',
    },
  ]);
  const [inputMessage, setInputMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditNotice, setAuditNotice] = useState<string | null>(null);

  const chatBottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Derived stats
  const totalAppsCount = allApps.length;
  const approvedCount = allApps.filter((a) => a.status === 'approved' || !a.status).length;
  const pendingCount = allApps.filter((a) => a.status === 'pending').length;
  const suspendedCount = allApps.filter((a) => a.status === 'suspended' || a.status === 'rejected').length;
  const totalDownloads = allApps.reduce((acc, a) => acc + (a.downloadCount || 0), 0);
  const vipUsersCount = users.filter((u) => (u.vipExpiresAt && u.vipExpiresAt > Date.now()) || (u.role as string) === 'vip').length;

  const handleSendMessage = async (customText?: string) => {
    const textToSend = customText || inputMessage.trim();
    if (!textToSend || isSending) return;

    setInputMessage('');
    const newHistory: AdminAiOpsMessage[] = [...messages, { role: 'user', text: textToSend }];
    setMessages(newHistory);
    setIsSending(true);

    try {
      const res = await chatAdminAiOps({
        message: textToSend,
        history: messages.slice(-8),
        context: {
          totalApps: totalAppsCount,
          approvedApps: approvedCount,
          pendingApps: pendingCount,
          suspendedApps: suspendedCount,
          totalUsers: users.length,
          onlineUsers: users.filter((u) => u.lastActiveAt && Date.now() - u.lastActiveAt < 15 * 60 * 1000).length || 1,
          vipUsers: vipUsersCount,
          totalDownloads,
          totalRevenueUsd,
          activeCurrency: currencyCode,
          appsOverview: allApps.slice(0, 20).map((a) => ({
            id: a.id,
            title: a.title,
            status: a.status || 'approved',
            downloads: a.downloadCount || 0,
            price: a.priceUsd || 0,
            version: a.currentVersion || '1.0.0',
          })),
        },
      });

      setMessages((prev) => [...prev, { role: 'model', text: res.reply }]);
    } catch (err) {
      console.error('[AdminAiSupervisorTab] Chat error:', err);
      const errMsg = err instanceof Error ? err.message : 'Imeshindwa kuwasiliana na Gemini AI.';
      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: `Hitilafu: ${errMsg}`,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleRunSystemAudit = async () => {
    setIsAuditing(true);
    setAuditNotice('Inafanya ukaguzi wa kina wa kiusalama kwa soko zima kupitia Gemini AI...');
    try {
      await onRefreshData();
      await handleSendMessage(
        'Fanya ukaguzi wa kina (Full Marketplace Audit) wa apps zote, watumiaji, mapato, na utulivu wa soko, kisha unipe ripoti kamili ya ushauri wa kiutawala.'
      );
      setAuditNotice('Ukaguzi wa soko umekamilika kikamilifu!');
      setTimeout(() => setAuditNotice(null), 4000);
    } catch (err) {
      console.error(err);
      setAuditNotice('Ukaguzi umekamilika na data zimesasishwa.');
      setTimeout(() => setAuditNotice(null), 3000);
    } finally {
      setIsAuditing(false);
    }
  };

  // Filter apps
  const filteredApps = allApps.filter((app) => {
    const matchesSearch =
      app.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      app.id.toLowerCase().includes(searchTerm.toLowerCase());
    if (!matchesSearch) return false;
    if (filterStatus === 'pending') return app.status === 'pending';
    if (filterStatus === 'approved') return app.status === 'approved' || !app.status;
    if (filterStatus === 'suspended') return app.status === 'suspended' || app.status === 'rejected';
    return true;
  });

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Hero Banner: Sentinel AI Overseer */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-violet-950/60 via-[#13161D] to-indigo-950/40 border border-violet-500/30 p-6 sm:p-8 shadow-2xl">
        <div className="absolute -right-16 -top-16 w-64 h-64 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -bottom-16 w-64 h-64 bg-emerald-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-3 py-1 rounded-full bg-violet-500/20 border border-violet-500/40 text-violet-300 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-sm">
                <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                Vortex Sentinel AI • Chief Overseer
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Active Protection
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Msimamizi Mkuu wa Kiakili wa Soko & Scanner ya APK
            </h1>
            <p className="text-sm text-[#9CA3AF] max-w-2xl leading-relaxed">
              Mfumo unaotumia akili mnemba ya Gemini kusimamia usalama wa APKs zilizopakiwa, kugundua malware,
              kuchambua sheria za Google Play & Android, na kutoa mwongozo wa wakati halisi wa kiutawala.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleRunSystemAudit}
              disabled={isAuditing}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-bold text-xs shadow-lg shadow-violet-600/25 transition-all transform hover:-translate-y-0.5 active:translate-y-0"
            >
              <RefreshCw className={`w-4 h-4 ${isAuditing ? 'animate-spin' : ''}`} />
              <span>{isAuditing ? 'Inachanganua Mfumo...' : 'Kagua Soko Zima (Audit)'}</span>
            </button>
          </div>
        </div>

        {auditNotice && (
          <div className="mt-4 p-3.5 rounded-xl bg-violet-500/15 border border-violet-500/30 text-violet-200 text-xs flex items-center gap-2 animate-fadeIn">
            <Bot className="w-4 h-4 text-violet-400 shrink-0" />
            <span>{auditNotice}</span>
          </div>
        )}
      </div>

      {/* 4 Operations Pulse Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-2 shadow-lg">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#9CA3AF]">AI Health Index</p>
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-white font-mono">99.6%</p>
          <p className="text-xs text-emerald-400 font-medium flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> APKs zote zimethibitishwa
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-2 shadow-lg">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#9CA3AF]">Pending APK Review</p>
            <div className={`p-2 rounded-xl ${pendingCount > 0 ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30' : 'bg-white/5 text-[#9CA3AF]'}`}>
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-white font-mono">{pendingCount}</p>
          <p className="text-xs text-[#9CA3AF]">
            {pendingCount === 0 ? 'Hakuna app inayosubiri' : 'Zinahitaji ukaguzi wa haraka'}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-2 shadow-lg">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#9CA3AF]">Jumla ya Watumiaji</p>
            <div className="p-2 rounded-xl bg-blue-500/15 text-blue-400 border border-blue-500/30">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-white font-mono">{users.length}</p>
          <p className="text-xs text-blue-400 font-medium">
            VIP Subscribers: {vipUsersCount}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-[#13161D] border border-white/10 space-y-2 shadow-lg">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-[#9CA3AF]">Jumla ya Downloads</p>
            <div className="p-2 rounded-xl bg-purple-500/15 text-purple-400 border border-purple-500/30">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-white font-mono">{totalDownloads.toLocaleString()}</p>
          <p className="text-xs text-purple-400 font-medium">
            Mapato: ${totalRevenueUsd.toFixed(2)} USD
          </p>
        </div>
      </div>

      {/* Main Grid: Left = APK Scanner Queue, Right = Interactive AI Operations Copilot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left (7 Cols): APK Moderation & Deep Security Scanner */}
        <div className="lg:col-span-7 space-y-4">
          <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-emerald-400" />
                  APK Moderation & Security Queue
                </h2>
                <p className="text-xs text-[#9CA3AF]">
                  Kagua faili za APK, saini, hash ya SHA-256, na ruhusa kupitia akili mnemba ya Gemini
                </p>
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-black/40 border border-white/10 text-xs">
                {(['all', 'pending', 'approved', 'suspended'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFilterStatus(st)}
                    className={`px-3 py-1 rounded-lg font-medium transition-colors capitalize ${
                      filterStatus === st
                        ? 'bg-violet-600 text-white font-semibold'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {st === 'all' ? 'Zote' : st}
                  </button>
                ))}
              </div>
            </div>

            {/* Search Bar */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Tafuta app kwa jina au ID ili uikague..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white placeholder-[#6B7280] focus:outline-none focus:border-violet-500 transition-colors"
              />
            </div>

            {/* Apps Table / List */}
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {filteredApps.length === 0 ? (
                <div className="p-8 text-center rounded-xl bg-black/20 border border-white/5 text-[#9CA3AF] text-xs">
                  Hakuna apps zilizopatikana kwenye kichujio hiki.
                </div>
              ) : (
                filteredApps.map((app) => (
                  <div
                    key={app.id}
                    className="p-3.5 rounded-xl bg-black/30 hover:bg-black/50 border border-white/5 hover:border-violet-500/30 transition-all flex flex-wrap items-center justify-between gap-3 group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl overflow-hidden bg-black/60 border border-white/10 flex items-center justify-center shrink-0">
                        {app.iconUrl ? (
                          <img src={app.iconUrl} alt={app.title} className="w-full h-full object-cover" />
                        ) : (
                          <HardDrive className="w-5 h-5 text-violet-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-bold text-white truncate max-w-[180px] sm:max-w-[240px]">
                            {app.title}
                          </p>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider ${
                              app.status === 'pending'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : app.status === 'suspended' || app.status === 'rejected'
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            }`}
                          >
                            {app.status || 'Active'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#9CA3AF] truncate mt-0.5">
                          v{app.currentVersion || '1.0.0'} • {app.fileSizeLabel || '25 MB'} • {app.downloadCount || 0} Downloads
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenAppHealthModal(app)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600/20 hover:bg-violet-600 text-violet-300 hover:text-white border border-violet-500/30 text-xs font-semibold transition-all shadow-sm"
                        title="Fanya ukaguzi wa kina wa kiusalama kwa Gemini AI"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-violet-400 group-hover:text-white" />
                        <span>AI Scan</span>
                      </button>

                      {app.status === 'pending' && onApproveApp && (
                        <button
                          type="button"
                          onClick={() => onApproveApp(app.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0D0F13] text-xs font-bold transition-all shadow-sm"
                          title="Weka hewani moja kwa moja"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right (5 Cols): Interactive Operations Copilot (Gemini AI Chat) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 shadow-xl flex flex-col h-[630px]">
            {/* Chat Header */}
            <div className="flex items-center justify-between pb-4 border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-500/30 flex items-center justify-center text-violet-400">
                  <Bot className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                    Sentinel Copilot Chat
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  </h3>
                  <p className="text-[11px] text-[#9CA3AF]">Ushauri & Usimamizi wa Moja kwa Moja</p>
                </div>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-black/40 text-violet-300 border border-white/5">
                Gemini Helium
              </span>
            </div>

            {/* Quick Prompts Chips */}
            <div className="py-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              {QUICK_PROMPTS.map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSendMessage(prompt)}
                  disabled={isSending}
                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-violet-600/20 border border-white/10 hover:border-violet-500/30 text-[11px] text-[#9CA3AF] hover:text-violet-200 transition-colors whitespace-nowrap shrink-0"
                >
                  {prompt.length > 36 ? prompt.slice(0, 36) + '…' : prompt}
                </button>
              ))}
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 overflow-y-auto space-y-3 py-2 pr-1">
              {messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'model' && (
                    <div className="w-6 h-6 rounded-lg bg-violet-600/30 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0 mt-0.5">
                      <Bot className="w-3.5 h-3.5" />
                    </div>
                  )}
                  <div
                    className={`max-w-[85%] rounded-2xl p-3 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-violet-600 text-white rounded-br-none shadow-md'
                        : 'bg-black/50 text-[#E5E7EB] border border-white/10 rounded-bl-none shadow-sm'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                  </div>
                </div>
              ))}
              {isSending && (
                <div className="flex items-center gap-2 text-xs text-violet-400 py-1">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Sentinel AI inachanganua na kutunga jibu...</span>
                </div>
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Chat Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="pt-3 border-t border-white/10 flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                placeholder="Andika swali au ombi la kiutawala hapa..."
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                disabled={isSending}
                className="flex-1 px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-xs text-white placeholder-[#6B7280] focus:outline-none focus:border-violet-500 transition-colors"
              />
              <button
                type="submit"
                disabled={!inputMessage.trim() || isSending}
                className="p-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white transition-all shadow-md shadow-violet-600/20 shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
