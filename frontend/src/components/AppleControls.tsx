import React, { useEffect } from 'react';
import { Minus, Plus, X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  disableDismiss?: boolean;
  children: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  disableDismiss = false,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disableDismiss) onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, disableDismiss, onClose]);

  if (!open) return null;

  return (
    <div
      className="scrim-enter fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xl sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget && !disableDismiss) onClose();
      }}
    >
      <div className="sheet-enter w-full sm:max-w-[500px] max-h-[92vh] flex flex-col bg-[var(--bg-canvas)] sm:rounded-[24px] rounded-t-[24px] shadow-[0_24px_80px_rgba(0,0,0,0.42)] overflow-hidden">
        {/* Grabber */}
        <div className="pt-2.5 pb-1 flex justify-center shrink-0">
          <span
            className="w-9 h-1 rounded-full bg-[var(--text-tertiary)]/40"
            aria-hidden="true"
          />
        </div>

        {/* Sheet Header */}
        <div className="px-5 pt-2 pb-4 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-[22px] leading-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[13px] leading-[18px] text-[var(--text-secondary)] mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={disableDismiss}
            aria-label={`Close ${title}`}
            className="pressable min-w-[44px] min-h-[44px] rounded-full bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" strokeWidth={2} />
          </button>
        </div>

        {/* Scrollable Sheet Body */}
        <div className="px-5 pb-6 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};

interface StepperProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  ariaLabel: string;
}

export const Stepper: React.FC<StepperProps> = ({
  value,
  onChange,
  min = 0,
  max = 9999,
  step = 1,
  unit,
  ariaLabel,
}) => {
  const decrement = () => {
    const next = Math.max(min, Number((value - step).toFixed(2)));
    onChange(next);
  };

  const increment = () => {
    const next = Math.min(max, Number((value + step).toFixed(2)));
    onChange(next);
  };

  return (
    <div className="inline-flex items-center gap-3">
      <span className="text-[15px] font-normal text-[var(--text-primary)] tabular-nums min-w-[54px] text-right">
        {value}
        {unit ? (
          <span className="text-[12px] text-[var(--text-secondary)] ml-1">{unit}</span>
        ) : null}
      </span>
      <div className="inline-flex items-center rounded-[12px] bg-[var(--surface-2)] overflow-hidden">
        <button
          type="button"
          onClick={decrement}
          disabled={value <= min}
          aria-label={`Decrease ${ariaLabel}`}
          className="pressable w-[44px] h-[44px] inline-flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--surface-3)] disabled:opacity-35 cursor-pointer"
        >
          <Minus className="w-4 h-4" strokeWidth={2} />
        </button>
        <span className="w-px h-5 bg-[var(--separator)]" aria-hidden="true" />
        <button
          type="button"
          onClick={increment}
          disabled={value >= max}
          aria-label={`Increase ${ariaLabel}`}
          className="pressable w-[44px] h-[44px] inline-flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--surface-3)] disabled:opacity-35 cursor-pointer"
        >
          <Plus className="w-4 h-4" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
};

interface IOSToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
}

export const IOSToggle: React.FC<IOSToggleProps> = ({ checked, onChange, ariaLabel }) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className="pressable min-h-[44px] inline-flex items-center justify-end cursor-pointer"
    >
      <span
        className={`relative inline-flex w-[51px] h-[31px] rounded-full transition-colors duration-200 ${
          checked ? 'bg-[var(--accent-green)]' : 'bg-[var(--surface-2)]'
        }`}
      >
        <span
          className={`inline-block w-[27px] h-[27px] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.22)] transform transition-transform duration-200 mt-[2px] ${
            checked ? 'translate-x-[22px]' : 'translate-x-[2px]'
          }`}
        />
      </span>
    </button>
  );
};
