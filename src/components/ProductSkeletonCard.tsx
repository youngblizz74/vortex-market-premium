import React from 'react';

export function ProductSkeletonCard({ variant = 'row' }: { variant?: 'row' | 'tile' | 'banner' | 'default' }) {
  if (variant === 'row') {
    return (
      <div className="flex items-center gap-3.5 py-2.5 px-2.5 -mx-2.5 rounded-2xl animate-pulse">
        <div className="w-12 h-12 rounded-2xl bg-white/10 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-4 bg-white/10 rounded-md w-3/5" />
          <div className="h-3 bg-white/5 rounded-md w-2/5" />
        </div>
        <div className="w-16 h-7 bg-white/10 rounded-full shrink-0" />
      </div>
    );
  }

  if (variant === 'tile') {
    return (
      <div className="flex flex-col animate-pulse">
        <div className="w-full aspect-square rounded-[22.5%] bg-white/10" />
        <div className="h-3.5 bg-white/10 rounded-md w-4/5 mt-2.5" />
        <div className="h-3 bg-white/5 rounded-md w-3/5 mt-1.5" />
      </div>
    );
  }

  if (variant === 'banner') {
    return (
      <div className="flex flex-col gap-3 animate-pulse">
        <div className="aspect-[16/9] w-full rounded-2xl bg-white/10" />
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-[13px] bg-white/10 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="h-4 bg-white/10 rounded-md w-2/3" />
            <div className="h-3 bg-white/5 rounded-md w-1/2" />
          </div>
          <div className="w-16 h-7 bg-white/10 rounded-full shrink-0" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-2xl bg-[#171A22]/75 animate-pulse space-y-3">
      <div className="flex items-center gap-3.5">
        <div className="w-12 h-12 rounded-2xl bg-white/10 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-4 bg-white/10 rounded-md w-3/4" />
          <div className="h-3 bg-white/5 rounded-md w-1/2" />
        </div>
        <div className="w-16 h-7 bg-white/10 rounded-full shrink-0" />
      </div>
      <div className="h-3 bg-white/5 rounded-md w-full" />
    </div>
  );
}
