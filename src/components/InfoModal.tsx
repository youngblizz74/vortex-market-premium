import { useState } from 'react';
import { X } from 'lucide-react';
import { LEGAL_AND_INFO_PAGES } from '../data/seedCatalog';
import { submitReport } from '../lib/marketplaceService';
import type { ReportReason, UserPrivate } from '../types/marketplace';
import { CustomSelect } from './admin/CustomSelect';

interface InfoModalProps {
  pageKey: string;
  user: UserPrivate | null;
  onRequestAuth: () => void;
  onClose: () => void;
}

export function InfoModal({ pageKey, user, onRequestAuth, onClose }: InfoModalProps) {
  const [reason, setReason] = useState<ReportReason>('other');
  const [details, setDetails] = useState('');
  const [status, setStatus] = useState('');

  if (pageKey === 'report-issue') {
    const handleSend = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!user) {
        onRequestAuth();
        return;
      }
      try {
        await submitReport({
          targetType: 'app',
          targetId: 'platform-issue',
          appTitle: 'Vortex Premium Market',
          reason,
          details,
          reporterUid: user.uid,
        });
        setStatus('Issue logged. Our administrators will review it shortly.');
        setDetails('');
      } catch {
        setStatus('Unable to send report right now.');
      }
    };

    return (
      <div className="backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
        <div className="modal-enter w-full max-w-lg bg-[#171A22] border border-white/10 rounded-2xl p-6 space-y-5 shadow-2xl">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-3xl font-semibold text-[#F3F4F6]">Report an Issue</h2>
              <p className="text-xs text-[#9CA3AF] mt-1">Flag bugs, broken links, or policy concerns.</p>
            </div>
            <button type="button" onClick={onClose} className="p-2 text-[#9CA3AF] hover:text-[#F3F4F6]">
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleSend} className="space-y-4">
            <div className="block text-xs text-[#9CA3AF]">
              <span className="block mb-1">Category</span>
              <CustomSelect
                value={reason}
                onChange={(val) => setReason(val as ReportReason)}
                accent="emerald"
                triggerClassName="bg-[#0D0F13] border-white/10 rounded-lg px-3 py-2 text-sm"
                options={[
                  { value: 'other', label: 'Platform bug or link issue' },
                  { value: 'malware', label: 'Security vulnerability' },
                  { value: 'copyright', label: 'DMCA / copyright concern' },
                  { value: 'spam', label: 'Abuse or spam' },
                ]}
              />
            </div>
            <label className="block text-xs text-[#9CA3AF]">
              Description
              <textarea
                required
                minLength={5}
                maxLength={1000}
                rows={4}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Include the app name, URL, or steps to reproduce…"
                className="mt-1 w-full bg-[#0D0F13] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F3F4F6] outline-none"
              />
            </label>
            {status && <p className="text-xs text-[#10B981]">{status}</p>}
            <div className="flex justify-end gap-3">
              <button type="button" onClick={onClose} className="px-4 py-2 text-xs text-[#9CA3AF]">
                Close
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-lg"
              >
                {user ? 'Submit Issue' : 'Sign In to Submit'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const content = LEGAL_AND_INFO_PAGES[pageKey];
  if (!content) return null;

  return (
    <div className="backdrop-enter fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="modal-enter w-full max-w-xl bg-[#171A22] border border-white/10 rounded-2xl p-7 space-y-6 max-h-[85vh] overflow-y-auto shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F3F4F6]">{content.title}</h2>
            <p className="text-xs text-[#9CA3AF] mt-1">{content.subtitle}</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-[#9CA3AF] hover:text-[#F3F4F6]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-5 border-t border-white/[0.08] pt-5">
          {content.sections.map((s) => (
            <div key={s.heading} className="space-y-1.5">
              <h3 className="text-sm font-semibold text-[#10B981]">{s.heading}</h3>
              <p className="text-sm text-[#D1D5DB] leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>
        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-medium text-[#F3F4F6] border border-white/15 hover:border-[#10B981]/50 rounded-lg"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
