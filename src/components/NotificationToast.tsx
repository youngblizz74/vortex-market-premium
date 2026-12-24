import React, { useEffect, useState } from 'react';
import { Bell, X, ArrowRight } from 'lucide-react';
import type { NotificationItem } from '../types/marketplace';

interface NotificationToastProps {
  notifications: NotificationItem[];
  currentUserUid?: string;
  onOpenNotifications: () => void;
}

export function NotificationToast({ notifications, currentUserUid, onOpenNotifications }: NotificationToastProps) {
  const [activeToast, setActiveToast] = useState<NotificationItem | null>(null);

  useEffect(() => {
    if (!currentUserUid || notifications.length === 0) return;
    const latestUnread = notifications.find(
      (n) => n.recipientUid === currentUserUid && !n.read
    );

    if (latestUnread) {
      setActiveToast(latestUnread);
      const timer = window.setTimeout(() => {
        setActiveToast(null);
      }, 5000);
      return () => window.clearTimeout(timer);
    }
  }, [notifications, currentUserUid]);

  if (!activeToast) return null;

  return (
    <div className="fixed top-16 right-4 sm:right-6 z-50 max-w-sm w-full bg-[#171A22]/95 border border-emerald-500/40 rounded-2xl p-4 shadow-2xl backdrop-blur-xl animate-slide-down">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
          <Bell className="w-4 h-4 animate-bounce" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-xs font-bold text-white truncate">{activeToast.title}</h4>
            <button
              type="button"
              onClick={() => setActiveToast(null)}
              className="text-[#9CA3AF] hover:text-white p-0.5"
              aria-label="Close notification toast"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-[#9CA3AF] mt-0.5 line-clamp-2 leading-relaxed">
            {activeToast.message}
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveToast(null);
              onOpenNotifications();
            }}
            className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            <span>View in notifications</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
