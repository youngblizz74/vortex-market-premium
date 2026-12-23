import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  badge?: string;
}

interface CustomSelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchable?: boolean;
  className?: string;
  triggerClassName?: string;
  accent?: 'emerald' | 'amber' | 'blue';
  disabled?: boolean;
}

const ACCENT_STYLES = {
  emerald: {
    openBorder: 'border-emerald-500/60 ring-1 ring-emerald-500/20',
    activeItem: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    check: 'text-emerald-400',
    badge: 'bg-emerald-500/15 text-emerald-300',
  },
  amber: {
    openBorder: 'border-[#D4AF37]/70 ring-1 ring-[#D4AF37]/20',
    activeItem: 'bg-[#D4AF37]/15 text-[#F4E2A1] border-[#D4AF37]/30',
    check: 'text-[#D4AF37]',
    badge: 'bg-[#D4AF37]/15 text-[#F4E2A1]',
  },
  blue: {
    openBorder: 'border-blue-500/60 ring-1 ring-blue-500/20',
    activeItem: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    check: 'text-blue-400',
    badge: 'bg-blue-500/15 text-blue-300',
  },
};

export function CustomSelect({
  value,
  options,
  onChange,
  placeholder = 'Select an option…',
  searchable = false,
  className = '',
  triggerClassName = '',
  accent = 'emerald',
  disabled = false,
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const accentStyle = ACCENT_STYLES[accent];

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q)) ||
        (opt.badge && opt.badge.toLowerCase().includes(q))
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const showSearch = searchable || options.length > 7;

  return (
    <div ref={rootRef} className={`relative w-full ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#161A23] border text-left text-xs transition-all outline-none disabled:opacity-50 ${
          open ? accentStyle.openBorder : 'border-white/10 hover:border-white/25'
        } ${triggerClassName}`}
      >
        <div className="min-w-0 flex-1 flex items-center gap-2">
          {selected?.badge && (
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold shrink-0 ${accentStyle.badge}`}>
              {selected.badge}
            </span>
          )}
          <span className={`truncate font-medium ${selected ? 'text-white' : 'text-[#9CA3AF]'}`}>
            {selected ? selected.label : placeholder}
          </span>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-[#9CA3AF] shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-white' : ''
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 z-50 rounded-xl bg-[#141821] border border-white/15 shadow-2xl shadow-black/60 overflow-hidden">
          {showSearch && (
            <div className="p-2 border-b border-white/10 bg-[#10131A]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter list…"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#1A1F2B] border border-white/10 text-xs text-white placeholder-[#6B7280] outline-none focus:border-white/25"
                />
              </div>
            </div>
          )}

          <div className="max-h-60 overflow-y-auto p-1.5 space-y-1">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-[11px] text-[#9CA3AF]">
                No matching items
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-left border transition-colors ${
                      isSelected
                        ? accentStyle.activeItem
                        : 'border-transparent text-[#D1D5DB] hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        {opt.badge && (
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${accentStyle.badge}`}>
                            {opt.badge}
                          </span>
                        )}
                        <span className="text-xs font-medium truncate">{opt.label}</span>
                      </div>
                      {opt.description && (
                        <p className="text-[10px] text-[#9CA3AF] mt-0.5 truncate">{opt.description}</p>
                      )}
                    </div>
                    {isSelected && <Check className={`w-3.5 h-3.5 shrink-0 ${accentStyle.check}`} />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface CustomMultiSelectProps {
  values: string[];
  options: SelectOption[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  accent?: 'emerald' | 'amber' | 'blue';
}

export function CustomMultiSelect({
  values,
  options,
  onChange,
  placeholder = 'Select items…',
  accent = 'amber',
}: CustomMultiSelectProps) {
  const [query, setQuery] = useState('');
  const accentStyle = ACCENT_STYLES[accent];
  const safeValues = Array.isArray(values) ? values : [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q))
    );
  }, [options, query]);

  const toggle = (val: string) => {
    if (safeValues.includes(val)) {
      onChange(safeValues.filter((v) => v !== val));
    } else {
      onChange([...safeValues, val]);
    }
  };

  return (
    <div className="rounded-xl bg-[#141821] border border-white/10 overflow-hidden">
      <div className="p-2 border-b border-white/10 bg-[#10131A] flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#1A1F2B] border border-white/10 text-xs text-white placeholder-[#6B7280] outline-none focus:border-white/25"
          />
        </div>
        {safeValues.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold text-[#9CA3AF] hover:text-white bg-white/5 shrink-0"
          >
            <X className="w-3 h-3" />
            {safeValues.length}
          </button>
        )}
      </div>

      <div className="max-h-40 overflow-y-auto p-1.5 space-y-1">
        {filtered.length === 0 ? (
          <div className="px-3 py-3 text-center text-[11px] text-[#9CA3AF]">No items found</div>
        ) : (
          filtered.map((opt) => {
            const active = safeValues.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => toggle(opt.value)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left border transition-colors ${
                  active
                    ? accentStyle.activeItem
                    : 'border-transparent text-[#D1D5DB] hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <span className="text-xs truncate">{opt.label}</span>
                <span
                  className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                    active ? `${accentStyle.activeItem}` : 'border-white/20 bg-black/30'
                  }`}
                >
                  {active && <Check className={`w-3 h-3 ${accentStyle.check}`} />}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
