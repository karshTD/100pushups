import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'default' | 'compact';
  fullWidth?: boolean;
  className?: string;
  disabled?: boolean;
  tabbable?: boolean;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'default',
  fullWidth = false,
  className = '',
  disabled = false,
  tabbable = true,
}: SegmentedControlProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [thumb, setThumb] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });
  const [animate, setAnimate] = useState(false);

  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  const measure = useCallback(() => {
    const activeBtn = buttonRefs.current[activeIdx];
    const container = containerRef.current;
    if (!activeBtn || !container) return;
    setThumb({
      left: activeBtn.offsetLeft,
      width: activeBtn.offsetWidth,
      ready: true,
    });
  }, [activeIdx]);

  useLayoutEffect(() => {
    measure();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    return () => ro.disconnect();
  }, [measure, options]);

  const handleSelect = (next: T) => {
    if (next !== value) {
      setAnimate(true);
      onChange(next);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleSelect(options[(idx + 1) % options.length].value);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleSelect(options[(idx - 1 + options.length) % options.length].value);
    }
  };

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`relative ${
        fullWidth ? 'flex w-full' : 'inline-flex'
      } items-center p-1 rounded-[12px] bg-black/[0.045] dark:bg-white/[0.065] backdrop-blur-xl backdrop-saturate-150 border border-black/[0.06] dark:border-white/[0.09] shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-[inset_0_1px_2px_rgba(0,0,0,0.32)] gap-0.5 ${className}`}
    >
      {/* Sliding selection thumb with 180ms spring and subtle Apple frosted glass tint */}
      {thumb.ready && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1 bottom-1 left-0 rounded-[9px] bg-[linear-gradient(180deg,rgba(255,255,255,0.92)_0%,rgba(241,247,255,0.78)_100%)] dark:bg-[linear-gradient(180deg,rgba(255,255,255,0.20)_0%,rgba(190,220,255,0.10)_100%)] backdrop-blur-xl backdrop-saturate-150 border border-white/90 dark:border-white/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,1),inset_0_-1px_0_rgba(0,122,255,0.06),0_2px_8px_rgba(15,23,42,0.08),0_1px_2px_rgba(15,23,42,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.30),inset_0_-1px_0_rgba(255,255,255,0.04),0_4px_12px_rgba(0,0,0,0.36)] ${
            animate ? 'segmented-thumb' : ''
          }`}
          style={{
            width: `${thumb.width}px`,
            transform: `translate3d(${thumb.left}px, 0, 0)`,
          }}
        />
      )}

      {options.map((opt, idx) => {
        const active = opt.value === value;
        const focusable = tabbable && !disabled && active;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            aria-disabled={disabled || undefined}
            tabIndex={focusable ? 0 : -1}
            disabled={disabled}
            onClick={() => {
              if (!disabled) handleSelect(opt.value);
            }}
            onKeyDown={(e) => {
              if (!disabled) handleKeyDown(e, idx);
            }}
            className={`relative z-10 pressable ${
              fullWidth ? 'flex-1' : ''
            } ${
              size === 'compact' ? 'min-h-[44px] px-3 text-[13px]' : 'min-h-[44px] px-3.5 text-[15px]'
            } rounded-[9px] font-medium whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center transition-colors ${
              active
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="truncate max-w-[120px]">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
