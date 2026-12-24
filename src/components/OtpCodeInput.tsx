import React, { useEffect, useRef } from 'react';

interface OtpCodeInputProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  disabled?: boolean;
  error?: boolean;
  autoFocus?: boolean;
  masked?: boolean;
  onComplete?: (code: string) => void;
}

export function OtpCodeInput({
  value,
  onChange,
  length = 6,
  disabled = false,
  error = false,
  autoFocus = true,
  masked = false,
  onComplete,
}: OtpCodeInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, idx) => {
    const ch = value[idx];
    return ch && /\d/.test(ch) ? ch : '';
  });

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputRefs.current[0]?.focus();
    }
  }, [autoFocus, disabled]);

  const serializeSlots = (slots: string[]): string =>
    slots.map((d) => (d && /\d/.test(d) ? d : ' ')).join('').replace(/\s+$/, '');

  const updateAt = (index: number, rawDigit: string) => {
    const clean = rawDigit.replace(/\D/g, '');
    const next = [...digits];

    if (!clean) {
      next[index] = '';
      onChange(serializeSlots(next));
      return;
    }

    let cursor = index;
    for (const ch of clean) {
      if (cursor >= length) break;
      next[cursor] = ch;
      cursor++;
    }

    const joined = serializeSlots(next);
    onChange(joined);

    if (cursor < length) {
      inputRefs.current[cursor]?.focus();
    } else {
      inputRefs.current[length - 1]?.focus();
    }

    const allFilled = next.length === length && next.every((d) => /^\d$/.test(d));
    if (allFilled && onComplete) {
      onComplete(next.join(''));
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        onChange(next.join(''));
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        onChange(next.join(''));
        inputRefs.current[index - 1]?.focus();
      }
      return;
    }
    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
      return;
    }
    if (e.key === 'ArrowRight' && index < length - 1) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    onChange(pasted);
    const focusIdx = Math.min(pasted.length, length - 1);
    inputRefs.current[focusIdx]?.focus();
    if (pasted.length === length && onComplete) {
      onComplete(pasted);
    }
  };

  return (
    <div
      className="flex items-center justify-center gap-2 sm:gap-2.5"
      role="group"
      aria-label={`Enter ${length}-digit verification code`}
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputRefs.current[index] = el;
          }}
          type={masked ? 'password' : 'text'}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={length}
          disabled={disabled}
          value={digit}
          placeholder=" "
          aria-label={`Digit ${index + 1} of ${length}`}
          onChange={(e) => updateAt(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.currentTarget.select()}
          className={`w-11 h-12 sm:w-12 sm:h-14 rounded-lg text-center text-xl font-bold font-mono-nums transition-all outline-none select-none disabled:opacity-50 ${
            error
              ? 'bg-red-500/12 border-2 border-red-500/80 text-red-200 focus:ring-2 focus:ring-red-500/25'
              : digit
              ? 'bg-[#10B981]/14 border-2 border-[#10B981] text-white focus:ring-2 focus:ring-[#10B981]/30'
              : 'bg-[#090B10] border-2 border-white/25 text-white hover:border-white/45 focus:border-[#10B981] focus:bg-[#11151E] focus:ring-2 focus:ring-[#10B981]/25'
          }`}
        />
      ))}
    </div>
  );
}
