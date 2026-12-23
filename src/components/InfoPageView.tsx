import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, ExternalLink, FileText, MessageCircle, Send } from 'lucide-react';
import { LEGAL_PAGES, LEGAL_PAGE_LIST } from '../data/legalPages';
import { submitReport } from '../lib/marketplaceService';
import type { LegalPageKey, ReportReason, UserPrivate } from '../types/marketplace';
import { usePreferences } from '../contexts/PreferencesContext';
import { CustomSelect } from './admin/CustomSelect';

interface InfoPageViewProps {
  pageKey: LegalPageKey;
  user: UserPrivate | null;
  onBack: () => void;
  onOpenPage: (key: LegalPageKey) => void;
  onRequestAuth: () => void;
}

export function InfoPageView({
  pageKey,
  user,
  onBack,
  onOpenPage,
  onRequestAuth,
}: InfoPageViewProps) {
  const { t } = usePreferences();
  const [reason, setReason] = useState<ReportReason>('other');
  const [appRef, setAppRef] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setStatusMessage('');
    setStatusError('');
  }, [pageKey]);

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequestAuth();
      return;
    }
    setSubmitting(true);
    setStatusError('');
    setStatusMessage('');
    try {
      const combinedDetails = appRef.trim()
        ? `[Reference: ${appRef.trim()}]\n\n${details.trim()}`
        : details.trim();
      await submitReport({
        targetType: 'app',
        targetId: appRef.trim() || 'platform-issue',
        appTitle: appRef.trim() || 'Vortex Premium Market',
        reason,
        details: combinedDetails.slice(0, 1000),
        reporterUid: user.uid,
      });
      setStatusMessage(
        'Your report has been logged successfully. Authorized administrators review security and copyright notices within 24 hours.'
      );
      setAppRef('');
      setDetails('');
    } catch {
      setStatusError('Unable to submit your report right now. Please try again shortly.');
    } finally {
      setSubmitting(false);
    }
  };

  const currentMeta = LEGAL_PAGE_LIST.find((p) => p.key === pageKey);
  const otherPages = LEGAL_PAGE_LIST.filter((p) => p.key !== pageKey);
  const content = pageKey !== 'report-issue' ? LEGAL_PAGES[pageKey] : null;

  return (
    <div className="min-h-screen w-full bg-black text-white">
      {/* Minimal Sticky Top Bar */}
      <header className="sticky top-0 z-30 bg-black/95 backdrop-blur-md border-b border-white/15">
        <div className="max-w-4xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-white hover:text-white/75 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('legal.backToMarket')}</span>
          </button>
          <span className="text-xs uppercase tracking-[0.14em] text-white/60 truncate">
            {currentMeta?.category || 'Vortex'}
          </span>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-5 sm:px-8 py-12 sm:py-16 space-y-12">
        {pageKey === 'report-issue' ? (
          <>
            {/* Report an Issue Hero */}
            <section className="space-y-4 border-b border-white/15 pb-10">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-white/60">
                Support & Enforcement
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-white">
                Report an Issue
              </h1>
              <p className="text-base sm:text-lg text-white/80 leading-relaxed max-w-2xl">
                Submit a platform bug, security vulnerability, DMCA/copyright takedown notice,
                counter-notification, or abuse concern directly to Vortex Premium Market
                administrators.
              </p>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-white/60">
                <span>Security & DMCA triage: within 24 hours</span>
                <span>Standard review: 2 business days</span>
              </div>
            </section>

            {/* Full-Page Black & White Submission Form */}
            <section className="grid grid-cols-1 lg:grid-cols-3 gap-10">
              <form
                onSubmit={handleReportSubmit}
                className="lg:col-span-2 space-y-6 border border-white/20 rounded-2xl p-6 sm:p-8 bg-black"
              >
                <div className="space-y-1.5">
                  <label htmlFor="report-category" className="block text-sm font-medium text-white">
                    Issue Category
                  </label>
                  <CustomSelect
                    value={reason}
                    onChange={(val) => setReason(val as ReportReason)}
                    accent="emerald"
                    triggerClassName="bg-black border-white/25 rounded-xl px-4 py-3 text-sm"
                    options={[
                      { value: 'other', label: 'Platform bug or broken download link' },
                      { value: 'malware', label: 'Security vulnerability or malware concern' },
                      { value: 'copyright', label: 'DMCA / copyright takedown or counter-notice' },
                      { value: 'misleading', label: 'Misleading listing or permission mismatch' },
                      { value: 'spam', label: 'Abuse, fake reviews, or spam' },
                      { value: 'inappropriate', label: 'Inappropriate content' },
                    ]}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="report-app-ref" className="block text-sm font-medium text-white">
                    App Name, Package ID, or Page (optional)
                  </label>
                  <input
                    id="report-app-ref"
                    type="text"
                    maxLength={120}
                    value={appRef}
                    onChange={(e) => setAppRef(e.target.value)}
                    placeholder="e.g., Apex Audio Studio or /vip"
                    className="w-full bg-black border border-white/25 rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/40 outline-none focus:border-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="report-details" className="block text-sm font-medium text-white">
                      Detailed Description
                    </label>
                    <span className="text-xs font-mono-nums text-white/50">
                      {details.length}/900
                    </span>
                  </div>
                  <textarea
                    id="report-details"
                    required
                    minLength={10}
                    maxLength={900}
                    rows={7}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder="Provide steps to reproduce, SHA-256 mismatch details, or copyright ownership information and your contact statement…"
                    className="w-full bg-black border border-white/25 rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/40 outline-none focus:border-white leading-relaxed"
                  />
                </div>

                {statusMessage && (
                  <div className="flex items-start gap-3 p-4 rounded-xl border border-white/30 bg-white/5 text-sm text-white">
                    <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-white" />
                    <p className="leading-relaxed">{statusMessage}</p>
                  </div>
                )}

                {statusError && (
                  <div className="p-4 rounded-xl border border-white/30 bg-white/5 text-sm text-white">
                    {statusError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <p className="text-xs text-white/60">
                    {user
                      ? `Submitting as ${user.email}`
                      : 'Sign in required so our team can verify and track your report.'}
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white text-black text-sm font-semibold hover:bg-white/90 transition-colors disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {submitting
                        ? 'Submitting…'
                        : user
                          ? 'Submit Report'
                          : 'Sign In to Submit'}
                    </span>
                  </button>
                </div>
              </form>

              <aside className="space-y-6 text-sm">
                <div className="space-y-2 border-t border-white/15 pt-5">
                  <h2 className="font-semibold text-white">For DMCA Claims</h2>
                  <p className="text-white/75 leading-relaxed">
                    Include identification of the original copyrighted work, the exact Vortex
                    listing URL or title, a good-faith statement, and your electronic signature.
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenPage('dmca')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-white underline underline-offset-4 hover:text-white/75"
                  >
                    <span>Read full DMCA Policy</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-2 border-t border-white/15 pt-5">
                  <h2 className="font-semibold text-white">Security Disclosures</h2>
                  <p className="text-white/75 leading-relaxed">
                    Please do not publicly disclose exploitable vulnerabilities before our
                    administrators complete triage and publish a fix.
                  </p>
                </div>

                <div className="space-y-2 border-t border-white/15 pt-5">
                  <h2 className="font-semibold text-white">Privacy Reminder</h2>
                  <p className="text-white/75 leading-relaxed">
                    Never include passwords, secret keys, or payment card numbers in a report.
                  </p>
                </div>

                <div className="space-y-3 border-t border-white/15 pt-5">
                  <div className="flex items-center gap-2 text-white font-semibold">
                    <MessageCircle className="w-4 h-4 text-[#4ADE80]" />
                    <h2>WhatsApp Payment Support</h2>
                  </div>
                  <p className="text-white/75 leading-relaxed">
                    Need urgent help confirming a mobile money or card payment? Reach support directly on{' '}
                    <span className="font-mono-nums text-white">+255727740299</span>.
                  </p>
                  <a
                    href={`https://wa.me/255727740299?text=${encodeURIComponent(
                      `Hello Vortex Support, I need assistance${user?.email ? ` (${user.email})` : ''}.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#052E1C] text-xs font-bold transition-colors"
                  >
                    <span>Chat on WhatsApp</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </aside>
            </section>
          </>
        ) : content ? (
          <>
            {/* Document Header */}
            <section className="space-y-5 border-b border-white/15 pb-10">
              <div className="inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-white/60">
                <FileText className="w-3.5 h-3.5" />
                <span>{content.category}</span>
              </div>
              <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-white">
                {content.title}
              </h1>
              <p className="text-base sm:text-lg text-white/80 leading-relaxed max-w-3xl">
                {content.subtitle}
              </p>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs font-mono-nums text-white/60">
                <span>Effective: {content.effectiveDate}</span>
                <span>Last Updated: {content.lastUpdated}</span>
                <span>Version {content.version}</span>
                <span>{content.readTime}</span>
              </div>
            </section>

            {/* Executive Summary */}
            <section className="border-l-2 border-white pl-5 py-1">
              <p className="text-xs uppercase tracking-[0.16em] text-white/55 mb-2">
                {t('legal.summary')}
              </p>
              <p className="text-base text-white/90 leading-relaxed">{content.summary}</p>
            </section>

            {/* Table of Contents */}
            <nav
              aria-label="Table of contents"
              className="border border-white/15 rounded-2xl p-6 space-y-3 bg-black"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/60">
                {t('legal.onThisPage')}
              </p>
              <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2">
                {content.sections.map((section) => (
                  <li key={section.id}>
                    <button
                      type="button"
                      onClick={() => scrollToSection(section.id)}
                      className="text-left text-sm text-white/80 hover:text-white underline-offset-4 hover:underline transition-colors"
                    >
                      {section.heading}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>

            {/* Comprehensive Document Sections */}
            <article className="space-y-12">
              {content.sections.map((section) => (
                <section
                  key={section.id}
                  id={section.id}
                  className="scroll-mt-24 space-y-4 border-b border-white/10 pb-10 last:border-b-0"
                >
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                    {section.heading}
                  </h2>

                  {section.paragraphs.map((paragraph, idx) => (
                    <p
                      key={idx}
                      className="text-[15px] sm:text-base text-white/80 leading-7 max-w-3xl"
                    >
                      {paragraph}
                    </p>
                  ))}

                  {section.bullets && section.bullets.length > 0 && (
                    <ul className="space-y-3 pt-1 pl-5 list-disc marker:text-white/50 max-w-3xl">
                      {section.bullets.map((item, idx) => (
                        <li key={idx} className="text-[15px] text-white/80 leading-7">
                          {item}
                        </li>
                      ))}
                    </ul>
                  )}

                  {section.note && (
                    <div className="mt-3 border border-white/20 rounded-xl p-4 text-sm text-white/85 leading-relaxed max-w-3xl">
                      {section.note}
                    </div>
                  )}
                </section>
              ))}
            </article>
          </>
        ) : null}

        {/* Directory of All Legal & Info Pages */}
        <footer className="border-t border-white/15 pt-10 space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-white/60">
              {t('legal.allPages')}
            </h2>
            <button
              type="button"
              onClick={onBack}
              className="text-xs text-white/75 hover:text-white underline underline-offset-4"
            >
              {t('legal.returnHome')}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {otherPages.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onOpenPage(item.key)}
                className="group flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border border-white/15 hover:border-white/50 text-left transition-colors bg-black"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{item.label}</p>
                  <p className="text-[11px] text-white/55">{item.category}</p>
                </div>
                <ArrowRight className="w-4 h-4 text-white/50 group-hover:text-white shrink-0 transition-colors" />
              </button>
            ))}
          </div>
          <p className="text-xs text-white/45 pt-4">
            © {new Date().getFullYear()} Vortex Premium Market. All rights reserved.
          </p>
        </footer>
      </main>
    </div>
  );
}
