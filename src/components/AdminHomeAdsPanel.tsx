import { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Megaphone, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import type { HomeAd } from '../types/marketplace';
import {
  adminDeleteHomeAd,
  adminFetchAllHomeAds,
  adminSaveHomeAd,
  adminToggleHomeAdActive,
} from '../lib/homeAdsService';
import { isSafeUrl } from '../lib/format';
import { ImagePickerSheet } from './ImagePickerSheet';

interface AdminHomeAdsPanelProps {
  onAdsChanged: () => void;
}

export function AdminHomeAdsPanel({ onAdsChanged }: AdminHomeAdsPanelProps) {
  const [ads, setAds] = useState<HomeAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // Form state
  const [editing, setEditing] = useState<HomeAd | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [badge, setBadge] = useState('Promo');
  const [imageUrl, setImageUrl] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [order, setOrder] = useState('1');
  const [active, setActive] = useState(true);
  const [showImagePicker, setShowImagePicker] = useState(false);
  const [bannerBroken, setBannerBroken] = useState(false);

  useEffect(() => {
    setBannerBroken(false);
  }, [imageUrl]);

  const loadAds = useCallback(async () => {
    setLoading(true);
    try {
      const items = await adminFetchAllHomeAds();
      setAds(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load home ads.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAds();
  }, [loadAds]);

  const resetForm = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setBadge('Promo');
    setImageUrl('');
    setCtaLabel('');
    setCtaUrl('');
    setOrder(String(ads.length + 1));
    setActive(true);
    setError('');
  };

  const startEdit = (ad: HomeAd) => {
    setEditing(ad);
    setTitle(ad.title);
    setDescription(ad.description);
    setBadge(ad.badge || '');
    setImageUrl(ad.imageUrl || '');
    setCtaLabel(ad.ctaLabel || '');
    setCtaUrl(ad.ctaUrl || '');
    setOrder(String(ad.order ?? 1));
    setActive(Boolean(ad.active));
    setFeedback('');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    setError('');
    try {
      await adminSaveHomeAd({
        id: editing?.id,
        existingCreatedAt: editing?.createdAt,
        title,
        description,
        badge,
        imageUrl,
        ctaLabel,
        ctaUrl,
        order: Number(order) || 0,
        active,
      });
      setFeedback(editing ? 'Home ad updated.' : 'New home ad published.');
      await loadAds();
      onAdsChanged();
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save home ad.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (ad: HomeAd) => {
    setError('');
    try {
      await adminToggleHomeAdActive(ad, !ad.active);
      setFeedback(`"${ad.title}" is now ${!ad.active ? 'visible' : 'hidden'} on Home.`);
      await loadAds();
      onAdsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update visibility.');
    }
  };

  const handleDelete = async (ad: HomeAd) => {
    setError('');
    try {
      await adminDeleteHomeAd(ad.id);
      setFeedback(`Deleted "${ad.title}".`);
      if (editing?.id === ad.id) resetForm();
      await loadAds();
      onAdsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete home ad.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Create / Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="p-6 bg-[#171A22] border border-white/[0.08] rounded-2xl space-y-5"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Megaphone className="w-5 h-5 text-[#10B981]" />
            <div>
              <h2 className="text-base font-semibold text-[#F3F4F6]">
                {editing ? `Edit Home Ad: ${editing.title}` : 'Create Home Page Ad / Tangazo'}
              </h2>
              <p className="text-xs text-[#9CA3AF]">
                Active ads rotate inside the bottom card on the marketplace Home page.
              </p>
            </div>
          </div>
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              className="p-1.5 text-[#9CA3AF] hover:text-white rounded-lg hover:bg-white/5"
              aria-label="Cancel edit"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block text-xs text-[#9CA3AF]">
            Title *
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Weekend VIP Flash Offer — 30% Off"
              className="mt-1.5 w-full bg-[#0D0F13] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-[#F3F4F6] placeholder:text-[#6B7280] outline-none focus:border-[#10B981]/50"
            />
          </label>

          <label className="block text-xs text-[#9CA3AF]">
            Badge Label (optional)
            <input
              type="text"
              maxLength={30}
              value={badge}
              onChange={(e) => setBadge(e.target.value)}
              placeholder="Promo, Sponsored, New Offer, Tangazo…"
              className="mt-1.5 w-full bg-[#0D0F13] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-[#F3F4F6] placeholder:text-[#6B7280] outline-none focus:border-[#10B981]/50"
            />
          </label>
        </div>

        <label className="block text-xs text-[#9CA3AF]">
          Description *
          <textarea
            required
            minLength={5}
            maxLength={400}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Write the promotional message shown on the Home page bottom card…"
            className="mt-1.5 w-full bg-[#0D0F13] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-[#F3F4F6] placeholder:text-[#6B7280] outline-none focus:border-[#10B981]/50"
          />
        </label>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="block text-xs text-[#9CA3AF]">
              Banner / Thumbnail Image (Gallery au URL)
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="text"
                  maxLength={500}
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://example.com/banner.jpg"
                  className="flex-1 min-w-0 bg-[#0D0F13] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-[#F3F4F6] placeholder:text-[#6B7280] outline-none focus:border-[#10B981]/50"
                />
                <button
                  type="button"
                  onClick={() => setShowImagePicker(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-semibold text-emerald-300 shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Gallery</span>
                </button>
              </div>
            </label>
            {imageUrl && (
              <div className="flex items-center gap-3 p-2 rounded-xl bg-[#0D0F13] border border-white/10">
                {bannerBroken ? (
                  <span className="text-[11px] text-amber-300">Picha haikupakia — tumia Gallery kuvuta link.</span>
                ) : (
                  <img
                    src={imageUrl}
                    alt="Ad preview"
                    referrerPolicy="no-referrer"
                    onError={() => setBannerBroken(true)}
                    className="h-12 w-20 rounded-lg object-cover border border-white/10 shrink-0"
                  />
                )}
                <span className="text-[10px] font-mono text-[#9CA3AF] truncate">{imageUrl}</span>
              </div>
            )}
          </div>

          <label className="block text-xs text-[#9CA3AF]">
            Display Order (lower shows first)
            <input
              type="number"
              min={0}
              max={10000}
              value={order}
              onChange={(e) => setOrder(e.target.value)}
              className="mt-1.5 w-full bg-[#0D0F13] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-[#F3F4F6] outline-none focus:border-[#10B981]/50 font-mono-nums"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block text-xs text-[#9CA3AF]">
            Button Label (optional)
            <input
              type="text"
              maxLength={40}
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder="e.g., Open VIP Market"
              className="mt-1.5 w-full bg-[#0D0F13] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-[#F3F4F6] placeholder:text-[#6B7280] outline-none focus:border-[#10B981]/50"
            />
          </label>

          <label className="block text-xs text-[#9CA3AF]">
            Target Link URL or Path (optional)
            <input
              type="text"
              maxLength={500}
              value={ctaUrl}
              onChange={(e) => setCtaUrl(e.target.value)}
              placeholder="/vip, /rewards, or https://..."
              className="mt-1.5 w-full bg-[#0D0F13] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-[#F3F4F6] placeholder:text-[#6B7280] outline-none focus:border-[#10B981]/50"
            />
          </label>
        </div>

        <label className="inline-flex items-center gap-2.5 text-xs text-[#D1D5DB] cursor-pointer">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="w-4 h-4 accent-[#10B981] rounded"
          />
          <span>Show this ad on the Home page immediately</span>
        </label>

        {feedback && <p className="text-xs text-[#10B981]">{feedback}</p>}
        {error && <p className="text-xs text-red-400">{error}</p>}

        <div className="flex items-center justify-end gap-3 pt-1">
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 text-xs text-[#9CA3AF] hover:text-white"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl transition-colors disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving…' : editing ? 'Save Changes' : 'Publish Ad'}</span>
          </button>
        </div>
      </form>

      {/* Existing Home Ads List */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-[#F3F4F6]">
          Configured Home Ads ({ads.length})
        </h3>
        {loading ? (
          <div className="p-8 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-xs text-[#9CA3AF]">
            Loading home ads…
          </div>
        ) : ads.length === 0 ? (
          <div className="p-10 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-sm text-[#9CA3AF]">
            No ads configured yet. Use the form above to add promotions that appear at the bottom of the Home page.
          </div>
        ) : (
          <div className="space-y-3">
            {ads.map((ad) => (
              <div
                key={ad.id}
                className="p-4 sm:p-5 bg-[#171A22] border border-white/[0.08] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {ad.imageUrl && isSafeUrl(ad.imageUrl) && (
                    <img
                      src={ad.imageUrl}
                      alt={ad.title}
                      referrerPolicy="no-referrer"
                      className="w-20 h-14 rounded-xl object-cover bg-[#0D0F13] border border-white/10 shrink-0"
                    />
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-nums text-[10px] text-[#9CA3AF]">
                        #{ad.order}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          ad.active
                            ? 'bg-[#10B981]/15 text-[#34D399]'
                            : 'bg-white/10 text-[#9CA3AF]'
                        }`}
                      >
                        {ad.active ? 'Active' : 'Hidden'}
                      </span>
                      {ad.badge && (
                        <span className="text-[10px] text-amber-300 uppercase tracking-wider">
                          {ad.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-[#F3F4F6] truncate">{ad.title}</p>
                    <p className="text-xs text-[#9CA3AF] line-clamp-2">{ad.description}</p>
                    {ad.ctaLabel && ad.ctaUrl && (
                      <p className="text-[11px] text-[#34D399] truncate">
                        Button: {ad.ctaLabel} → {ad.ctaUrl}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggle(ad)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-white/10 text-[#D1D5DB] hover:border-[#10B981]/40 hover:text-white transition-colors"
                    title={ad.active ? 'Hide from Home' : 'Show on Home'}
                  >
                    {ad.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{ad.active ? 'Hide' : 'Show'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(ad)}
                    className="p-2 rounded-lg border border-white/10 text-[#D1D5DB] hover:border-[#10B981]/40 hover:text-[#10B981] transition-colors"
                    aria-label={`Edit ${ad.title}`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(ad)}
                    className="p-2 rounded-lg border border-white/10 text-[#9CA3AF] hover:border-red-400/40 hover:text-red-400 transition-colors"
                    aria-label={`Delete ${ad.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ImagePickerSheet
        open={showImagePicker}
        onClose={() => setShowImagePicker(false)}
        title="Chagua Picha ya Home Ad"
        kind="banner"
        onSelect={(urls) => {
          if (urls[0]) {
            setBannerBroken(false);
            setImageUrl(urls[0]);
          }
        }}
      />
    </div>
  );
}
