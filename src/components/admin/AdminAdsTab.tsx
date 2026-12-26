import React, { useState, useRef } from 'react';
import {
  Megaphone,
  Bell,
  Send,
  Plus,
  Trash2,
  Image as ImageIcon,
  Link as LinkIcon,
  Upload,
  MousePointer,
  Check,
  Calendar,
  Loader2,
  X,
  FileCheck,
  Users,
  Crown,
  Store,
  Radio,
  Clock,
  Sparkles,
} from 'lucide-react';
import type { HomeAd, NotificationItem, NotificationKind, UserPrivate } from '../../types/marketplace';
import { uploadImageAsset } from '../../lib/api';
import { createNotification, deleteNotificationRecord } from '../../lib/marketplaceService';
import { formatDate } from '../../lib/format';
import { CustomSelect } from './CustomSelect';
import { ImagePickerSheet } from '../ImagePickerSheet';

interface AdminAdsTabProps {
  ads: HomeAd[];
  notifications?: NotificationItem[];
  users?: UserPrivate[];
  onAddAd: (ad: Omit<HomeAd, 'id'>) => Promise<void>;
  onDeleteAd: (adId: string) => Promise<void>;
  onRefreshNotifications?: () => Promise<void>;
}

export function AdminAdsTab({
  ads,
  notifications = [],
  users = [],
  onAddAd,
  onDeleteAd,
  onRefreshNotifications,
}: AdminAdsTabProps) {
  // Main view switcher: Ads vs Notifications
  const [subTab, setSubTab] = useState<'ads' | 'notifications'>('ads');

  // Ad Form State
  const [imageMode, setImageMode] = useState<'upload' | 'link'>('upload');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [showImagePicker, setShowImagePicker] = useState(false);
  const [previewBroken, setPreviewBroken] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setPreviewBroken(false);
  }, [imageUrl]);

  const [adTitle, setAdTitle] = useState('');
  const [adDescription, setAdDescription] = useState('');
  const [targetAppId, setTargetAppId] = useState('');
  const [adType, setAdType] = useState<'app' | 'vip' | 'discount' | 'free'>('app');
  const [oldPrice, setOldPrice] = useState('19.99');
  const [currentPrice, setCurrentPrice] = useState('9.99');
  const [endDate, setEndDate] = useState('');
  const [submittingAd, setSubmittingAd] = useState(false);
  const [adSuccess, setAdSuccess] = useState('');
  const [adError, setAdError] = useState('');

  // Notification Form State
  const [notifTarget, setNotifTarget] = useState<'broadcast' | 'vip' | 'developer' | 'single'>('broadcast');
  const [selectedUserUid, setSelectedUserUid] = useState('');
  const [notifType, setNotifType] = useState<NotificationKind>('announcement');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifAppId, setNotifAppId] = useState('');
  const [sendingNotif, setSendingNotif] = useState(false);
  const [notifSuccess, setNotifSuccess] = useState('');
  const [notifError, setNotifError] = useState('');
  const [localNotifications, setLocalNotifications] = useState<NotificationItem[]>(notifications);

  React.useEffect(() => {
    setLocalNotifications(notifications);
  }, [notifications]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setUploadError('Tafadhali chagua faili la picha (PNG, JPEG, au WebP).');
      return;
    }

    setUploadingImage(true);
    setUploadError('');
    setAdError('');
    try {
      const res = await uploadImageAsset(file);
      setImageUrl(res.url);
      setUploadedFileName(file.name);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Kushindwa kupakia picha.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleClearImage = () => {
    setImageUrl('');
    setUploadedFileName('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adTitle.trim() || !imageUrl.trim()) return;
    setSubmittingAd(true);
    setAdError('');
    try {
      const cleanTargetId = targetAppId.trim();
      await onAddAd({
        title: adTitle.trim(),
        description: adDescription.trim(),
        imageUrl: imageUrl.trim(),
        ctaUrl: cleanTargetId ? `/app/${cleanTargetId}` : '',
        ctaLabel: cleanTargetId
          ? adType === 'free'
            ? 'Download Free'
            : 'Explore Offer'
          : '',
        badge: adType.toUpperCase(),
        order: ads.length + 1,
        active: true,
      });
      setAdSuccess('Advertisement successfully published!');
      setAdTitle('');
      setAdDescription('');
      setImageUrl('');
      setUploadedFileName('');
      setTargetAppId('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setTimeout(() => setAdSuccess(''), 2500);
    } catch (err) {
      setAdError(err instanceof Error ? err.message : 'Kushindwa kuchapisha tangazo.');
    } finally {
      setSubmittingAd(false);
    }
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifMessage.trim()) return;
    setSendingNotif(true);
    setNotifSuccess('');
    setNotifError('');

    try {
      const cleanTitle = notifTitle.trim();
      const cleanMessage = notifMessage.trim();
      const cleanAppId = notifAppId.trim() || undefined;
      const nowMs = Date.now();

      let targetUids: string[] = [];
      let labelSummary = '';
      if (notifTarget === 'broadcast') {
        targetUids = ['broadcast'];
        labelSummary = 'watumiaji wote';
      } else if (notifTarget === 'single') {
        const chosen = selectedUserUid.trim();
        if (!chosen) {
          throw new Error('Tafadhali chagua mtumiaji maalum kabla ya kutuma.');
        }
        targetUids = [chosen];
        labelSummary = 'mtumiaji huyo';
      } else if (notifTarget === 'vip') {
        targetUids = users
          .filter((u) => Boolean(u.vipExpiresAt && u.vipExpiresAt > nowMs))
          .map((u) => u.uid);
        if (targetUids.length === 0) {
          throw new Error('Hakuna mwanachama wa VIP aliyekuwa active kwa sasa.');
        }
        labelSummary = `wanachama ${targetUids.length} wa VIP`;
      } else if (notifTarget === 'developer') {
        targetUids = users.filter((u) => u.role === 'developer').map((u) => u.uid);
        if (targetUids.length === 0) {
          throw new Error('Hakuna muuzaji (developer) aliyepatikana kwa sasa.');
        }
        labelSummary = `wauzaji ${targetUids.length}`;
      }

      for (const recipient of targetUids) {
        await createNotification({
          recipientUid: recipient,
          type: notifType,
          title: cleanTitle,
          message: cleanMessage,
          linkAppId: cleanAppId,
          strict: true,
        });
      }

      const addedItems: NotificationItem[] = targetUids.slice(0, 5).map((recipient, idx) => ({
        id: `local-${nowMs}-${idx}`,
        recipientUid: recipient,
        type: notifType,
        title: cleanTitle,
        message: cleanMessage,
        linkAppId: cleanAppId,
        read: false,
        createdAt: nowMs,
      }));

      setLocalNotifications((prev) => [...addedItems, ...prev]);
      setNotifSuccess(`Arifa imetumwa kwa ${labelSummary} kikamilifu!`);
      setNotifTitle('');
      setNotifMessage('');
      setNotifAppId('');
      if (onRefreshNotifications) {
        await onRefreshNotifications();
      }
      setTimeout(() => setNotifSuccess(''), 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Kushindwa kutuma arifa.';
      setNotifError(msg);
      console.error('Failed to send notification', err);
    } finally {
      setSendingNotif(false);
    }
  };

  const handleDeleteNotif = async (id: string) => {
    setNotifError('');
    try {
      await deleteNotificationRecord(id);
      setLocalNotifications((prev) => prev.filter((n) => n.id !== id));
      if (onRefreshNotifications) {
        await onRefreshNotifications();
      }
    } catch (err) {
      setNotifError(err instanceof Error ? err.message : 'Kushindwa kufuta arifa.');
      console.error(err);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header with Dual Sub-tabs Switcher */}
      <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-5 shadow-xl">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-400">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Ads & Notification Center</h2>
              <p className="text-xs text-[#9CA3AF]">
                Kituo kikuu cha kusimamia matangazo (Ads) na kutuma arifa kwa watumiaji (Notifications)
              </p>
            </div>
          </div>

          {/* Sub-tab Navigation Switcher */}
          <div className="flex flex-wrap sm:inline-flex p-1 bg-[#1C2029] rounded-xl border border-white/10 text-xs w-full sm:w-auto gap-1">
            <button
              type="button"
              onClick={() => setSubTab('ads')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                subTab === 'ads'
                  ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40 shadow-sm'
                  : 'text-[#9CA3AF] hover:text-white border border-transparent'
              }`}
            >
              <Megaphone className="w-4 h-4 shrink-0" />
              <span>Ads ({ads.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('notifications')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2 rounded-lg font-semibold transition-colors whitespace-nowrap ${
                subTab === 'notifications'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                  : 'text-[#9CA3AF] hover:text-white border border-transparent'
              }`}
            >
              <Bell className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Notifications ({localNotifications.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* SUB-TAB 1: ADVERTISEMENTS */}
      {subTab === 'ads' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-6 shadow-xl">
            {adError && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs font-medium">
                {adError}
              </div>
            )}
            {adSuccess && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-medium flex items-center gap-2">
                <Check className="w-4 h-4" />
                {adSuccess}
              </div>
            )}

            {/* Add Advertisement Form */}
            <form onSubmit={handleAdSubmit} className="space-y-5">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Create New Advertisement Campaign
              </h3>

              {/* Dual Image Input Section (Upload File OR Image Link) */}
              <div className="space-y-2.5 p-4 rounded-xl bg-[#1C2029]/80 border border-white/10">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-amber-400" />
                    Ad Banner Image (Njia ya Picha)
                  </label>

                  {/* Segmented control: Upload vs Link */}
                  <div className="inline-flex p-1 bg-black/40 rounded-xl border border-white/10 text-xs">
                    <button
                      type="button"
                      onClick={() => setImageMode('upload')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium transition-colors ${
                        imageMode === 'upload'
                          ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Image
                    </button>
                    <button
                      type="button"
                      onClick={() => setImageMode('link')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium transition-colors ${
                        imageMode === 'link'
                          ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      <LinkIcon className="w-3.5 h-3.5" />
                      Image Link (URL)
                    </button>
                  </div>
                </div>

                {/* Upload Area */}
                {imageMode === 'upload' ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowImagePicker(true)}
                      className="w-full flex flex-col items-center justify-center border-2 border-dashed border-white/20 hover:border-amber-400/50 rounded-xl p-5 cursor-pointer bg-white/[0.02] hover:bg-white/[0.04] transition-colors text-center space-y-1.5"
                    >
                      <Upload className="w-6 h-6 text-amber-400" />
                      <p className="text-xs font-medium text-white">
                        {imageUrl ? 'Badilisha Picha ya Tangazo (Gallery / URL)' : 'Bofya hapa kufungua Gallery au Kuvuta Link'}
                      </p>
                      <p className="text-[11px] text-[#9CA3AF]">PNG, JPG, WebP, GIF · hadi MB 12</p>
                    </button>
                    {uploadError && <p className="text-xs text-red-400 font-medium">{uploadError}</p>}
                  </div>
                ) : (
                  /* Link Input */
                  <div className="space-y-1">
                    <input
                      type="text"
                      value={imageUrl}
                      onChange={(e) => {
                        setImageUrl(e.target.value);
                        setUploadedFileName('');
                      }}
                      placeholder="https://images.unsplash.com/... au /api/assets/..."
                      className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 text-white text-sm focus:border-amber-400 outline-none"
                    />
                    <p className="text-[10px] text-[#9CA3AF]">
                      Ingiza link ya picha inayopatikana moja kwa moja (https://)
                    </p>
                  </div>
                )}

                {/* Live Banner Preview */}
                {imageUrl && (
                  <div className={`pt-2 flex items-center justify-between gap-3 p-3 rounded-xl bg-black/40 border ${previewBroken ? 'border-amber-500/40' : 'border-emerald-500/30'}`}>
                    <div className="flex items-center gap-3 min-w-0">
                      {previewBroken ? (
                        <div className="w-16 h-12 rounded-lg border border-amber-500/35 bg-amber-500/10 flex items-center justify-center text-[10px] text-amber-300 shrink-0 text-center px-1">
                          Imeshindwa
                        </div>
                      ) : (
                        <img
                          src={imageUrl}
                          alt="Preview"
                          referrerPolicy="no-referrer"
                          className="w-16 h-12 object-cover rounded-lg border border-white/10 shrink-0"
                          onError={() => setPreviewBroken(true)}
                        />
                      )}
                      <div className="min-w-0">
                        <p className={`text-xs font-bold flex items-center gap-1 ${previewBroken ? 'text-amber-300' : 'text-emerald-400'}`}>
                          <FileCheck className="w-3.5 h-3.5" />
                          {previewBroken ? 'Picha haikupakia — tumia Gallery/Vuta URL' : 'Picha Imehakikiwa'}
                        </p>
                        <p className="text-[11px] text-[#9CA3AF] truncate max-w-xs font-mono">
                          {uploadedFileName || imageUrl}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearImage}
                      className="p-1.5 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-colors shrink-0"
                      title="Ondoa picha"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AF] mb-1">Target Product / App ID</label>
                  <input
                    type="text"
                    value={targetAppId}
                    onChange={(e) => setTargetAppId(e.target.value)}
                    placeholder="e.g. app-12345 (inaelekeza kwenye bidhaa)"
                    className="w-full px-4 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-amber-400 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#9CA3AF] mb-1">Advertisement Type</label>
                  <CustomSelect
                    value={adType}
                    onChange={(val) => setAdType(val as 'app' | 'vip' | 'discount' | 'free')}
                    accent="amber"
                    options={[
                      { value: 'app', label: 'App Recommendation', badge: 'APP' },
                      { value: 'vip', label: 'VIP Offer', badge: 'VIP' },
                      { value: 'discount', label: 'Discounted Offer', badge: 'SALE' },
                      { value: 'free', label: 'Free Direct Download', badge: 'FREE' },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {adType === 'discount' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[#9CA3AF] mb-1">Old Price ($)</label>
                      <input
                        type="text"
                        value={oldPrice}
                        onChange={(e) => setOldPrice(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#9CA3AF] mb-1">Current Offer Price ($)</label>
                      <input
                        type="text"
                        value={currentPrice}
                        onChange={(e) => setCurrentPrice(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm outline-none"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#9CA3AF] mb-1">Campaign End Date</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AF] mb-1">Advertisement Title</label>
                  <input
                    type="text"
                    required
                    value={adTitle}
                    onChange={(e) => setAdTitle(e.target.value)}
                    placeholder="e.g. Ultimate Gaming Powerup"
                    className="w-full px-4 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-amber-400 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AF] mb-1">Description</label>
                  <input
                    type="text"
                    required
                    value={adDescription}
                    onChange={(e) => setAdDescription(e.target.value)}
                    placeholder="Get 50% extra performance today..."
                    className="w-full px-4 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-sm focus:border-amber-400 outline-none"
                  />
                </div>
              </div>

              {/* Green Add Ads button with mouse pointer */}
              <div className="flex justify-start pt-2">
                <button
                  type="submit"
                  disabled={submittingAd || !imageUrl}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#0D0F13] text-xs font-bold transition-colors shadow-lg"
                >
                  {submittingAd ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <MousePointer className="w-4 h-4 text-[#0D0F13]" />
                  )}
                  Add Ads
                </button>
              </div>
            </form>
          </div>

          {/* Active Ads List */}
          <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">
              Active Marketplace Advertisements
            </h3>
            {ads.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#9CA3AF]">Hakuna matangazo yanayoendelea kwa sasa.</p>
            ) : (
              <div className="space-y-3">
                {ads.map((ad) => (
                  <div
                    key={ad.id}
                    className="p-4 rounded-xl bg-[#1C2029] border border-white/10 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      {ad.imageUrl && (
                        <img
                          src={ad.imageUrl}
                          alt={ad.title}
                          className="w-16 h-12 rounded-lg object-cover border border-white/10 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-bold text-white truncate">{ad.title}</p>
                          <span className="px-2 py-0.5 rounded bg-amber-400/15 text-amber-400 text-[9px] font-bold">
                            {ad.badge || 'PROMO'}
                          </span>
                        </div>
                        <p className="text-xs text-[#9CA3AF] truncate mt-0.5">{ad.description}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteAd(ad.id)}
                      className="p-2 rounded-xl bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-colors shrink-0"
                      title="Remove Ad"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: NOTIFICATIONS (NOTIFY USERS) */}
      {subTab === 'notifications' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Send Notification to Users</h3>
                  <p className="text-xs text-[#9CA3AF]">
                    Tuma arifa rasmi kwa watumiaji wote, wanachama wa VIP, wauzaji, au mtumiaji maalum
                  </p>
                </div>
              </div>
            </div>

            {notifSuccess && (
              <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-medium flex items-center gap-2">
                <Check className="w-4 h-4" />
                {notifSuccess}
              </div>
            )}

            {notifError && (
              <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs font-medium flex items-center gap-2">
                <X className="w-4 h-4 shrink-0" />
                <span>{notifError}</span>
              </div>
            )}

            <form onSubmit={handleSendNotification} className="space-y-5 pt-2 border-t border-white/10">
              {/* Target Audience selection */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-white">Target Audience (Wapokeaji wa Arifa)</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { id: 'broadcast', label: 'All Users', icon: Users, desc: 'Watumiaji Wote' },
                    { id: 'vip', label: 'VIP Members', icon: Crown, desc: 'Wanachama wa VIP' },
                    { id: 'developer', label: 'Sellers Only', icon: Store, desc: 'Wauzaji / Maduka' },
                    { id: 'single', label: 'Specific User', icon: Radio, desc: 'Mtumiaji Maalum' },
                  ].map(({ id, label, icon: Icon, desc }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setNotifTarget(id as any)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        notifTarget === id
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 shadow-sm'
                          : 'bg-[#1C2029] border-white/10 text-[#9CA3AF] hover:text-white hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-bold text-xs text-white">
                        <Icon className="w-4 h-4 text-emerald-400" />
                        <span>{label}</span>
                      </div>
                      <p className="text-[10px] text-[#9CA3AF] mt-1 truncate">{desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Specific user selection dropdown if target === 'single' */}
              {notifTarget === 'single' && (
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AF] mb-1">
                    Select Specific User or Enter User UID
                  </label>
                  {users.length > 0 ? (
                    <CustomSelect
                      value={selectedUserUid}
                      onChange={setSelectedUserUid}
                      placeholder="-- Chagua Mtumiaji --"
                      searchable
                      options={users.map((u) => ({
                        value: u.uid,
                        label: u.displayName || u.username || u.uid,
                        description: u.email || u.uid,
                        badge: u.role === 'developer' ? 'SELLER' : 'USER',
                      }))}
                    />
                  ) : (
                    <input
                      type="text"
                      required
                      value={selectedUserUid}
                      onChange={(e) => setSelectedUserUid(e.target.value)}
                      placeholder="Enter user UID e.g. usr_12345"
                      className="w-full px-4 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-xs outline-none focus:border-emerald-500"
                    />
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#9CA3AF] mb-1">Notification Category</label>
                  <CustomSelect
                    value={notifType}
                    onChange={(val) => setNotifType(val as NotificationKind)}
                    options={[
                      { value: 'announcement', label: 'Official Announcement', description: 'Tangazo Rasmi' },
                      { value: 'release', label: 'New Product Release', description: 'Toleo Jipya' },
                      { value: 'update', label: 'Application Update', description: 'Sasisho la App' },
                      { value: 'vip_offer', label: 'Exclusive VIP Offer', description: 'Ofa ya VIP' },
                      { value: 'account', label: 'Security & Account Alert', description: 'Usalama na Akaunti' },
                    ]}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#9CA3AF] mb-1">
                    Direct Link to Product / App ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={notifAppId}
                    onChange={(e) => setNotifAppId(e.target.value)}
                    placeholder="e.g. app-12345 (inafungua app moja kwa moja)"
                    className="w-full px-4 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-xs outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#9CA3AF] mb-1">Notification Title (Kichwa cha Arifa)</label>
                <input
                  type="text"
                  required
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  placeholder="e.g. Vortex Market v2.5 Imetua! Pata Vipengele Vipya"
                  className="w-full px-4 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-xs outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#9CA3AF] mb-1">
                  Notification Message (Ujumbe wa Arifa)
                </label>
                <textarea
                  rows={3}
                  required
                  value={notifMessage}
                  onChange={(e) => setNotifMessage(e.target.value)}
                  placeholder="Andika maelezo ya kina ya arifa itakayoonekana kwenye akaunti za watumiaji..."
                  className="w-full px-4 py-2.5 rounded-xl bg-[#1C2029] border border-white/10 text-white text-xs outline-none focus:border-emerald-500"
                />
              </div>

              {/* Green Send Notification Button */}
              <div className="flex justify-start pt-2">
                <button
                  type="submit"
                  disabled={sendingNotif}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#0D0F13] text-xs font-bold transition-all shadow-lg active:scale-95"
                >
                  {sendingNotif ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#0D0F13]" />
                  ) : (
                    <Send className="w-4 h-4 text-[#0D0F13]" />
                  )}
                  Tuma Arifa kwa Watumiaji (Send Notification)
                </button>
              </div>
            </form>
          </div>

          {/* Sent Notifications History */}
          <div className="p-6 rounded-2xl bg-[#13161D] border border-white/10 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-400" />
                Sent Notifications History ({localNotifications.length})
              </h3>
            </div>

            {localNotifications.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#9CA3AF]">Bado hakuna arifa zilizotumwa.</p>
            ) : (
              <div className="space-y-2.5">
                {localNotifications.map((n) => (
                  <div
                    key={n.id}
                    className="p-4 rounded-xl bg-[#1C2029] border border-white/5 flex items-start justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-xs text-white truncate">{n.title}</span>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-bold uppercase font-mono">
                          {n.type}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 text-[10px] font-medium font-mono">
                          Target: {n.recipientUid === 'broadcast' ? 'Wote (All)' : n.recipientUid}
                        </span>
                      </div>
                      <p className="text-xs text-[#9CA3AF] leading-relaxed">{n.message}</p>
                      {n.linkAppId && (
                        <p className="text-[10px] text-amber-400 font-mono">Linked App: {n.linkAppId}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteNotif(n.id)}
                      className="p-1.5 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-colors shrink-0"
                      title="Futa arifa hii"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ImagePickerSheet
        open={showImagePicker}
        onClose={() => setShowImagePicker(false)}
        title="Chagua Picha ya Tangazo (Ad Banner)"
        kind="banner"
        onSelect={(urls) => {
          if (urls[0]) {
            setPreviewBroken(false);
            setImageUrl(urls[0]);
            setUploadedFileName('Gallery / Imported');
            setUploadError('');
          }
        }}
      />
    </div>
  );
}
