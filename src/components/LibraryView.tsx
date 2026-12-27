import { useMemo, useState } from 'react';
import { Download, ShieldAlert, UserCheck } from 'lucide-react';
import type {
  AppEntry,
  DeveloperProfile,
  DownloadRecord,
  FollowedDeveloper,
  RecentView,
  SavedItem,
  UserPrivate,
} from '../types/marketplace';
import { AppCard } from './AppCard';
import { AppIcon } from './AppIcon';
import { formatDate, shortHash } from '../lib/format';
import { usePreferences } from '../contexts/PreferencesContext';
import { RefundModal } from './user/RefundModal';

interface LibraryViewProps {
  user: UserPrivate | null;
  apps: AppEntry[];
  developers: DeveloperProfile[];
  saved: SavedItem[];
  downloads: DownloadRecord[];
  recent: RecentView[];
  following: FollowedDeveloper[];
  onSelectApp: (app: AppEntry, mode?: 'download' | 'update') => void;
  onDownloadApp: (app: AppEntry) => void;
  onToggleFollow: (dev: DeveloperProfile) => void;
  onRequestAuth: () => void;
}

type LibraryTab = 'downloads' | 'saved' | 'games' | 'recent' | 'following' | 'updates' | 'recommended';

export function LibraryView({
  user,
  apps,
  developers,
  saved,
  downloads,
  recent,
  following,
  onSelectApp,
  onDownloadApp,
  onToggleFollow,
  onRequestAuth,
}: LibraryViewProps) {
  const { t } = usePreferences();
  const [tab, setTab] = useState<LibraryTab>('downloads');
  const [selectedAppForRefund, setSelectedAppForRefund] = useState<AppEntry | null>(null);

  const appById = useMemo(() => new Map(apps.map((a) => [a.id, a])), [apps]);
  const devById = useMemo(() => new Map(developers.map((d) => [d.id, d])), [developers]);

  const savedApps = useMemo(
    () => saved.filter((s) => s.type === 'app').map((s) => appById.get(s.appId)).filter(Boolean) as AppEntry[],
    [saved, appById]
  );

  const favoriteGames = useMemo(
    () => saved.filter((s) => s.type === 'game').map((s) => appById.get(s.appId)).filter(Boolean) as AppEntry[],
    [saved, appById]
  );

  const recentApps = useMemo(
    () => recent.map((r) => appById.get(r.appId)).filter(Boolean) as AppEntry[],
    [recent, appById]
  );

  const updateEntries = useMemo(() => {
    const latestInstalled = new Map<string, { code: number; versionName: string }>();
    for (const d of downloads) {
      const prev = latestInstalled.get(d.appId);
      const code = Number(d.versionCode || 0);
      if (!prev || code >= prev.code) {
        latestInstalled.set(d.appId, { code, versionName: String(d.versionName || '').trim() });
      }
    }
    return apps
      .map((a) => {
        const installed = latestInstalled.get(a.id);
        if (!installed) return null;
        const hasHigherCode = Number(a.currentVersionCode || 1) > installed.code;
        const hasNewerString =
          Number(a.currentVersionCode || 1) === installed.code &&
          Boolean(installed.versionName) &&
          String(a.currentVersion || '').trim() !== installed.versionName;
        if (!hasHigherCode && !hasNewerString) return null;
        return { app: a, installedVersion: installed.versionName || '1.0.0' };
      })
      .filter((x): x is { app: AppEntry; installedVersion: string } => Boolean(x));
  }, [apps, downloads]);

  const availableUpdates = useMemo(() => updateEntries.map((u) => u.app), [updateEntries]);

  const recommendations = useMemo(() => {
    const savedIds = new Set(saved.map((s) => s.appId));
    const preferredCats = new Set(saved.map((s) => s.category));
    const matched = apps.filter((a) => !savedIds.has(a.id) && preferredCats.has(a.category));
    return (matched.length >= 3 ? matched : apps.filter((a) => !savedIds.has(a.id))).slice(0, 6);
  }, [apps, saved]);

  if (!user) {
    return (
      <div className="py-24 text-center max-w-md mx-auto space-y-4">
        <h1 className="font-display text-4xl font-semibold text-[#F3F4F6]">{t('library.title')}</h1>
        <p className="text-sm text-[#9CA3AF] leading-relaxed">
          {t('library.signInPrompt')}
        </p>
        <button
          type="button"
          onClick={onRequestAuth}
          className="px-6 py-3 text-sm font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl transition-colors"
        >
          {t('library.signInButton')}
        </button>
      </div>
    );
  }

  const tabs: Array<{ id: LibraryTab; label: string; count: number }> = [
    { id: 'downloads', label: t('library.downloads'), count: downloads.length },
    { id: 'saved', label: t('library.savedApps'), count: savedApps.length },
    { id: 'games', label: t('library.favoriteGames'), count: favoriteGames.length },
    { id: 'recent', label: t('library.recent'), count: recentApps.length },
    { id: 'following', label: t('library.following'), count: following.length },
    { id: 'updates', label: t('library.updates'), count: availableUpdates.length },
    { id: 'recommended', label: t('library.recommended'), count: recommendations.length },
  ];

  return (
    <div className="space-y-8 pb-12">
      <div className="border-b border-white/[0.08] pb-6">
        <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#F3F4F6]">
          {t('library.title')}
        </h1>
        <p className="text-sm text-[#9CA3AF] mt-2">
          Personal archive for {user.displayName} · {downloads.length} recorded downloads · {saved.length} saved titles.
        </p>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id
                ? 'bg-[#10B981] text-[#0D0F13] border-[#10B981]'
                : 'bg-[#171A22] text-[#C4C9D4] border-white/10 hover:border-[#10B981]/40'
            }`}
          >
            {t.label} <span className="font-mono-nums opacity-75 ml-1">{t.count}</span>
          </button>
        ))}
      </div>

      {tab === 'downloads' && (
        downloads.length === 0 ? (
          <div className="p-12 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-sm text-[#9CA3AF]">
            {t('library.emptyDownloads')}
          </div>
        ) : (
          <div className="overflow-x-auto border border-white/[0.07] rounded-2xl bg-[#171A22]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.07] text-xs text-[#9CA3AF]">
                <tr>
                  <th className="py-3 px-4 font-medium">Application</th>
                  <th className="py-3 px-4 font-medium">Version</th>
                  <th className="py-3 px-4 font-medium">Size</th>
                  <th className="py-3 px-4 font-medium">SHA-256</th>
                  <th className="py-3 px-4 font-medium">Downloaded</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {downloads.map((rec) => {
                  const current = appById.get(rec.appId);
                  return (
                    <tr key={rec.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <AppIcon appId={rec.appId} title={rec.appTitle} iconUrl={rec.iconUrl} size="sm" />
                          <span className="font-medium text-[#F3F4F6]">{rec.appTitle}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-nums text-xs text-[#10B981]">
                        v{rec.versionName}
                      </td>
                      <td className="py-3 px-4 font-mono-nums text-xs text-[#9CA3AF]">
                        {rec.fileSizeLabel}
                      </td>
                      <td className="py-3 px-4 font-mono-nums text-xs text-[#9CA3AF]">
                        {shortHash(rec.sha256)}
                      </td>
                      <td className="py-3 px-4 font-mono-nums text-xs text-[#9CA3AF]">
                        {formatDate(rec.downloadedAt)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {current && (
                          <div className="inline-flex items-center gap-2.5 justify-end">
                            <button
                              type="button"
                              onClick={() => onDownloadApp(current)}
                              className="inline-flex items-center gap-1 text-xs text-[#10B981] hover:text-[#34D399]"
                            >
                              <Download className="w-3.5 h-3.5" /> {t('library.redownload')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedAppForRefund(current)}
                              className="inline-flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300"
                              title="Request Refund"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" /> Refund
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {selectedAppForRefund && user && (
        <RefundModal
          user={user}
          app={selectedAppForRefund}
          onClose={() => setSelectedAppForRefund(null)}
          onSubmitted={() => setSelectedAppForRefund(null)}
        />
      )}

      {tab === 'saved' && (
        savedApps.length === 0 ? (
          <div className="p-12 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-sm text-[#9CA3AF]">
            {t('library.emptySaved')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {savedApps.map((app) => (
              <AppCard key={app.id} app={app} onSelect={onSelectApp} onDownload={onDownloadApp} />
            ))}
          </div>
        )
      )}

      {tab === 'games' && (
        favoriteGames.length === 0 ? (
          <div className="p-12 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-sm text-[#9CA3AF]">
            {t('library.emptyGames')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {favoriteGames.map((app) => (
              <AppCard key={app.id} app={app} onSelect={onSelectApp} onDownload={onDownloadApp} />
            ))}
          </div>
        )
      )}

      {tab === 'recent' && (
        recentApps.length === 0 ? (
          <div className="p-12 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-sm text-[#9CA3AF]">
            {t('library.emptyRecent')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {recentApps.map((app) => (
              <AppCard key={app.id} app={app} onSelect={onSelectApp} onDownload={onDownloadApp} />
            ))}
          </div>
        )
      )}

      {tab === 'following' && (
        following.length === 0 ? (
          <div className="p-12 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-sm text-[#9CA3AF]">
            {t('library.emptyFollowing')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {following.map((f) => {
              const dev = devById.get(f.developerId);
              return (
                <div
                  key={f.developerId}
                  className="p-5 bg-[#171A22] border border-white/[0.07] rounded-2xl flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#F3F4F6] truncate">{f.studioName}</h3>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      Followed {formatDate(f.followedAt)}
                    </p>
                  </div>
                  {dev && (
                    <button
                      type="button"
                      onClick={() => onToggleFollow(dev)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs text-[#10B981] border border-[#10B981]/40 rounded-lg"
                    >
                      <UserCheck className="w-3.5 h-3.5" /> Following
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}

      {tab === 'updates' && (
        updateEntries.length === 0 ? (
          <div className="p-12 text-center bg-[#171A22] border border-white/[0.07] rounded-2xl text-sm text-[#9CA3AF]">
            {t('library.emptyUpdates')}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.07] border border-white/[0.07] rounded-2xl bg-[#171A22] overflow-hidden">
            {updateEntries.map(({ app, installedVersion }) => (
              <div
                key={app.id}
                onClick={() => onSelectApp(app, 'update')}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/[0.03] cursor-pointer transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <AppIcon appId={app.id} title={app.title} iconUrl={app.iconUrl} size="md" />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm sm:text-base font-semibold text-[#F3F4F6] truncate">
                        {app.title}
                      </h3>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 font-mono-nums text-[11px] text-[#34D399]">
                        v{installedVersion} → v{app.currentVersion}
                      </span>
                    </div>
                    <p className="text-xs text-[#9CA3AF]">
                      {app.developerName} · {app.fileSizeLabel} · {formatDate(app.updatedAt)}
                    </p>
                    {app.whatsNew && (
                      <p className="text-xs text-[#D1D5DB] line-clamp-2 leading-relaxed pt-0.5">
                        {app.whatsNew}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectApp(app, 'update');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#0D0F13] bg-[#10B981] hover:bg-[#34D399] rounded-xl transition-all active:scale-95 whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('home.update')}
                </button>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'recommended' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {recommendations.map((app) => (
            <AppCard key={app.id} app={app} onSelect={onSelectApp} onDownload={onDownloadApp} />
          ))}
        </div>
      )}
    </div>
  );
}
