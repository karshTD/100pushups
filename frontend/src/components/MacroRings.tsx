import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { ProfileMode, UserTelemetry } from '../types';
import { SegmentedControl } from './SegmentedControl';

interface MacroRingsProps {
  profile: ProfileMode;
  userA: UserTelemetry;
  userB: UserTelemetry;
  onOpenMealModal: () => void;
}

type MacroDisplayMode = 'percent' | 'amount';
type MacroKey = 'protein' | 'calories' | 'carbs' | 'fat';

const RADIUS = 38;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

interface SingleRingProps {
  label: string;
  pct: number;
  consumedLabel: string;
  unitLabel: string;
  targetLabel: string;
  colorVar: string;
  drawn: boolean;
  flipped: boolean;
  staggerMs: number;
  onToggleFlip: () => void;
}

const NutritionRingItem: React.FC<SingleRingProps> = ({
  label,
  pct,
  consumedLabel,
  unitLabel,
  targetLabel,
  colorVar,
  drawn,
  flipped,
  staggerMs,
  onToggleFlip,
}) => {
  const displayPct = Math.max(0, pct);
  const clamped = Math.min(100, displayPct);
  const isComplete = displayPct >= 100;
  const offset = drawn ? CIRCUMFERENCE - (clamped / 100) * CIRCUMFERENCE : CIRCUMFERENCE;

  const prevCompleteRef = useRef(isComplete);
  const [pulseCount, setPulseCount] = useState(() => (isComplete ? 1 : 0));
  const [initialPulse, setInitialPulse] = useState(isComplete);

  useEffect(() => {
    if (isComplete && !prevCompleteRef.current) {
      setInitialPulse(false);
      setPulseCount((c) => c + 1);
    }
    prevCompleteRef.current = isComplete;
  }, [isComplete]);

  const faceClass =
    'py-2 px-2 flex flex-col items-center justify-center text-center gap-2.5';

  return (
    <div className="flip-scene w-full h-full flex items-center justify-center">
      <button
        type="button"
        onClick={onToggleFlip}
        aria-pressed={flipped}
        aria-label={`${label}: ${
          flipped
            ? `${consumedLabel} ${unitLabel} of ${targetLabel} ${unitLabel}`
            : `${isComplete ? 'Target reached, ' : ''}${displayPct}%, ${consumedLabel} of ${targetLabel} ${unitLabel}`
        }. Tap to flip.`}
        className="w-full h-full min-w-[44px] min-h-[44px] text-center cursor-pointer rounded-[14px] focus-visible:outline-2"
      >
        <div
          className={`flip-card w-full h-full ${flipped ? 'is-flipped' : ''}`}
          style={
            {
              transitionDelay: `${staggerMs}ms`,
              '--flip-delay': `${staggerMs}ms`,
            } as React.CSSProperties
          }
        >
          {/* Front Face: Clean Thin Percentage / Checkmark Ring */}
          <div aria-hidden={flipped} className={`flip-face flip-face-front ${faceClass}`}>
            <div
              key={isComplete ? `hit-${pulseCount}` : 'progress'}
              className={`relative w-[92px] h-[92px] flex items-center justify-center shrink-0 ${
                isComplete && pulseCount > 0 ? 'ring-complete-pulse' : ''
              }`}
              style={
                isComplete && initialPulse
                  ? { animationDelay: '520ms' }
                  : undefined
              }
            >
              <svg
                className="w-full h-full -rotate-90"
                viewBox="0 0 88 88"
                aria-hidden="true"
              >
                {/* Subtle circular tint directly behind the ring */}
                <circle
                  cx="44"
                  cy="44"
                  r={RADIUS + 2.75}
                  fill={colorVar}
                  fillOpacity="0.06"
                />
                {/* Ring Track */}
                <circle
                  cx="44"
                  cy="44"
                  r={RADIUS}
                  fill="none"
                  stroke="var(--ring-track)"
                  strokeWidth="5.5"
                />
                {/* Clean metric progress arc */}
                <circle
                  cx="44"
                  cy="44"
                  r={RADIUS}
                  fill="none"
                  stroke={colorVar}
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeDasharray={CIRCUMFERENCE}
                  strokeDashoffset={offset}
                  className="ring-progress-circle"
                />
              </svg>

              {isComplete ? (
                <span
                  className="absolute inline-flex items-center justify-center"
                  style={{ color: colorVar }}
                  aria-label="100% target reached"
                >
                  <Check className="w-6 h-6" strokeWidth={2.2} aria-hidden="true" />
                </span>
              ) : (
                <span
                  className="absolute inline-flex items-baseline justify-center text-[17px] leading-none font-normal tabular-nums"
                  style={{ color: colorVar }}
                >
                  {displayPct}
                  <span className="text-[12px] font-normal opacity-80 ml-[1px]">%</span>
                </span>
              )}
            </div>

            <span className="text-[13px] leading-[18px] font-medium text-[var(--text-secondary)] whitespace-nowrap">
              {label}
            </span>
          </div>

          {/* Back Face: Consumed Amount */}
          <div aria-hidden={!flipped} className={`flip-face flip-face-back ${faceClass}`}>
            <div className="w-full h-[92px] flex flex-col items-center justify-center gap-1.5">
              <div className="inline-flex items-baseline justify-center gap-0.5">
                <span
                  className="text-[24px] leading-[28px] font-light tracking-[-0.02em] tabular-nums"
                  style={{ color: colorVar }}
                >
                  {consumedLabel}
                </span>
                <span className="text-[13px] font-normal text-[var(--text-secondary)]">
                  {unitLabel}
                </span>
              </div>

              <div className="w-full max-w-[84px] h-1 rounded-full bg-[var(--ring-track)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${clamped}%`,
                    backgroundColor: colorVar,
                  }}
                />
              </div>

              <span className="text-[12px] leading-[16px] text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                of {targetLabel} {unitLabel}
              </span>
            </div>

            <span className="text-[13px] leading-[18px] font-medium text-[var(--text-secondary)] whitespace-nowrap">
              {label}
            </span>
          </div>
        </div>
      </button>
    </div>
  );
};

export const MacroRings: React.FC<MacroRingsProps> = ({
  profile,
  userA,
  userB,
  onOpenMealModal,
}) => {
  const [drawn, setDrawn] = useState(false);
  const [displayMode, setDisplayMode] = useState<MacroDisplayMode>('percent');
  const [cardFlipped, setCardFlipped] = useState<Record<MacroKey, boolean>>({
    protein: false,
    calories: false,
    carbs: false,
    fat: false,
  });
  const [useStagger, setUseStagger] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const handleModeChange = (mode: MacroDisplayMode) => {
    setDisplayMode(mode);
    setUseStagger(true);
    const next = mode === 'amount';
    setCardFlipped({
      protein: next,
      calories: next,
      carbs: next,
      fat: next,
    });
  };

  const handleToggleSingle = (key: MacroKey) => {
    setUseStagger(false);
    setCardFlipped((prev) => {
      const updated = { ...prev, [key]: !prev[key] };
      const allAmount = Object.values(updated).every(Boolean);
      const allPercent = Object.values(updated).every((v) => !v);
      if (allAmount) setDisplayMode('amount');
      else if (allPercent) setDisplayMode('percent');
      return updated;
    });
  };

  const u = profile === 'userB' ? userB : userA;

  const proteinPct = Math.round((u.proteinHit / Math.max(1, u.proteinTarget)) * 100);
  const caloriePct = Math.round((u.calorieHit / Math.max(1, u.calorieTarget)) * 100);
  const carbsPct = Math.round((u.carbsHit / Math.max(1, u.carbsTarget)) * 100);
  const fatPct = Math.round((u.fatHit / Math.max(1, u.fatTarget)) * 100);

  const proteinDelta = Number((u.proteinHit - u.proteinTarget).toFixed(1));
  const calorieDelta = Math.round(u.calorieHit - u.calorieTarget);
  const proteinOver = proteinDelta > 0;
  const calorieOver = calorieDelta > 0;
  const proteinRem = Math.max(0, Number((u.proteinTarget - u.proteinHit).toFixed(1)));
  const calorieRem = Math.max(0, Math.round(u.calorieTarget - u.calorieHit));

  return (
    <section className="h-full rounded-[22px] p-5 flex flex-col gap-5 bg-[var(--surface-1)] border border-[var(--separator)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[22px] leading-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Nutrition
          </h2>
          <p className="text-[13px] text-[var(--text-secondary)] tabular-nums">
            {profile === 'compare' ? (
              <>
                Showing {u.label} (rings) · {userA.label}{' '}
                <span className="font-medium text-[var(--c-protein)]">
                  {userA.proteinHit}g P
                </span>{' '}
                /{' '}
                <span className="font-medium text-[var(--c-calories)]">
                  {userA.calorieHit.toLocaleString()} kcal
                </span>{' '}
                · {userB.label}{' '}
                <span className="font-medium text-[var(--c-protein)]">
                  {userB.proteinHit}g P
                </span>{' '}
                /{' '}
                <span className="font-medium text-[var(--c-calories)]">
                  {userB.calorieHit.toLocaleString()} kcal
                </span>
              </>
            ) : !proteinOver && !calorieOver ? (
              <>
                <span className="font-medium text-[var(--c-protein)]">
                  {proteinRem}g protein
                </span>{' '}
                and{' '}
                <span className="font-medium text-[var(--c-calories)]">
                  {calorieRem.toLocaleString()} kcal
                </span>{' '}
                remaining
              </>
            ) : (
              <>
                <span className="font-medium text-[var(--c-protein)]">
                  {proteinOver ? `+${proteinDelta}g protein over` : `${proteinRem}g protein remaining`}
                </span>{' '}
                ·{' '}
                <span className="font-medium text-[var(--c-calories)]">
                  {calorieOver
                    ? `+${calorieDelta.toLocaleString()} kcal over`
                    : `${calorieRem.toLocaleString()} kcal remaining`}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <SegmentedControl<MacroDisplayMode>
            ariaLabel="Toggle macro percentage or consumed amount"
            size="compact"
            value={displayMode}
            onChange={handleModeChange}
            options={[
              { value: 'percent', label: '%' },
              { value: 'amount', label: 'Amt' },
            ]}
          />

          <button
            type="button"
            onClick={onOpenMealModal}
            aria-label="Log Meal"
            title="Log Meal"
            className="pressable w-11 h-11 min-w-[44px] min-h-[44px] rounded-[12px] bg-[#166534]/[0.13] hover:bg-[#166534]/[0.20] dark:bg-[#166534]/35 dark:hover:bg-[#166534]/45 backdrop-blur-md border border-[#166534]/20 dark:border-[#4ADE80]/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] text-[#14532D] dark:text-[#86EFAC] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path
                d="M15.6 4.2C18.9 4.2 20.6 6.8 19.9 10.1C19.3 12.8 16.6 15.2 13.5 15.6C11.8 15.8 10.4 15.0 9.6 13.9C8.7 12.6 8.8 10.7 9.8 9.1C11.2 6.7 13.2 4.2 15.6 4.2Z"
                fill="currentColor"
                fillOpacity="0.18"
              />
              <path d="M10.2 14.3L6.3 18.2" />
              <circle cx="4.9" cy="17.3" r="1.6" />
              <circle cx="6.7" cy="19.1" r="1.6" />
              <path d="M14.7 7.1C15.9 7.0 17.0 7.8 17.2 9.0" strokeOpacity="0.7" />
            </svg>
          </button>
        </div>
      </div>

      {/* Four Nutrition Rings directly on the Nutrition card surface */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-x-4 gap-y-5 flex-1 place-items-center content-center">
        <NutritionRingItem
          label="Protein"
          pct={proteinPct}
          consumedLabel={String(u.proteinHit)}
          unitLabel="g"
          targetLabel={String(u.proteinTarget)}
          colorVar="var(--c-protein)"
          drawn={drawn}
          flipped={cardFlipped.protein}
          staggerMs={useStagger ? 0 : 0}
          onToggleFlip={() => handleToggleSingle('protein')}
        />
        <NutritionRingItem
          label="Calories"
          pct={caloriePct}
          consumedLabel={u.calorieHit.toLocaleString()}
          unitLabel="kcal"
          targetLabel={u.calorieTarget.toLocaleString()}
          colorVar="var(--c-calories)"
          drawn={drawn}
          flipped={cardFlipped.calories}
          staggerMs={useStagger ? 45 : 0}
          onToggleFlip={() => handleToggleSingle('calories')}
        />
        <NutritionRingItem
          label="Carbs"
          pct={carbsPct}
          consumedLabel={String(u.carbsHit)}
          unitLabel="g"
          targetLabel={String(u.carbsTarget)}
          colorVar="var(--c-carbs)"
          drawn={drawn}
          flipped={cardFlipped.carbs}
          staggerMs={useStagger ? 90 : 0}
          onToggleFlip={() => handleToggleSingle('carbs')}
        />
        <NutritionRingItem
          label="Fat"
          pct={fatPct}
          consumedLabel={String(u.fatHit)}
          unitLabel="g"
          targetLabel={String(u.fatTarget)}
          colorVar="var(--c-fat)"
          drawn={drawn}
          flipped={cardFlipped.fat}
          staggerMs={useStagger ? 135 : 0}
          onToggleFlip={() => handleToggleSingle('fat')}
        />
      </div>
    </section>
  );
};
