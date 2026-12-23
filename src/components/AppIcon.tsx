import { useEffect, useState } from 'react';
import { APP_ICON_PALETTES } from '../data/seedCatalog';
import { isSafeUrl } from '../lib/format';

interface AppIconProps {
  appId: string;
  title: string;
  iconUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-10 h-10 rounded-xl text-xs',
  md: 'w-14 h-14 rounded-2xl text-sm',
  lg: 'w-20 h-20 rounded-2xl text-lg',
  xl: 'w-28 h-28 rounded-3xl text-2xl',
};

export function AppIcon({ appId, title, iconUrl, size = 'md', className = '' }: AppIconProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [iconUrl]);
  const palette = APP_ICON_PALETTES[appId] || {
    bg: '#1E293B',
    accent: '#34D399',
    monogram: title
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase(),
  };

  if (iconUrl && isSafeUrl(iconUrl) && !imgFailed) {
    return (
      <img
        src={iconUrl}
        alt={`${title} icon`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${SIZE_MAP[size]} shrink-0 object-cover border border-white/10 bg-[#171A22] ${className}`}
      />
    );
  }

  return (
    <div
      className={`${SIZE_MAP[size]} shrink-0 flex items-center justify-center border border-white/15 select-none relative overflow-hidden shadow-md ${className}`}
      style={{
        background: `linear-gradient(135deg, ${palette.accent} 0%, ${palette.bg} 100%)`,
      }}
      aria-label={`${title} icon`}
    >
      <div
        className="absolute inset-0 opacity-35"
        style={{
          background: 'radial-gradient(circle at 25% 20%, rgba(255,255,255,0.45), transparent 60%)',
        }}
      />
      <span className="relative z-10 font-bold tracking-tight text-white drop-shadow-sm leading-none">
        {palette.monogram}
      </span>
    </div>
  );
}
