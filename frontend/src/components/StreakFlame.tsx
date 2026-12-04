import React, { useState } from 'react';
import { FLAME_TIERS, type FlameTier, type WeeklyFlameStats } from '../data/telemetry';
import { BottomSheet } from './AppleControls';

interface FlameSvgProps {
  tier: FlameTier;
  size: number;
  excited?: boolean;
  tiltDeg?: number;
  flareKey?: number;
  flicker?: boolean;
}

export const FlameSvg: React.FC<FlameSvgProps> = ({
  tier,
  size,
  excited = false,
  tiltDeg = 0,
  flareKey = 0,
  flicker = true,
}) => {
  return (
    <span
      key={flareKey}
      className={
        flareKey > 0
          ? 'streak-flame-flare inline-flex items-center justify-center'
          : 'inline-flex items-center justify-center'
      }
      style={{
        transform: `rotate(${tiltDeg.toFixed(1)}deg) scale(${excited ? 1.08 : 1})`,
        transition: 'transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)',
      }}
    >
      <svg
        width={size}
        height={Math.round(size * 1.18)}
        viewBox="0 0 64 76"
        fill="none"
        aria-hidden="true"
        className={`overflow-visible select-none ${flicker ? 'streak-flame-flicker' : ''}`}
      >
        {/* Outer Flame Tongue */}
        <path
          d="M32 6 C35 16, 46 23, 50 35 C54 47, 48 64, 32 68 C16 64, 10 47, 14 35 C16.5 27, 21.5 22, 23 16 C23.5 22, 26.5 25, 27 25 C26.5 18, 28.5 11, 32 6 Z"
          fill={tier.outer}
        />

        {/* Mid Luminous Flame */}
        <path
          d="M32 20 C35 28, 43 34, 44.5 44 C46 53.5, 41 64, 32 66.5 C23 64, 18 53.5, 19.5 44 C20.5 37.5, 24.5 33, 26 28.5 C26.5 32.5, 28.5 35, 29 35 C28.5 30, 30 24.5, 32 20 Z"
          fill={tier.mid}
        />

        {/* Inner Core */}
        <path
          d="M32 37 C34.5 42.5, 38.5 47, 38.5 53.5 C38.5 59, 35.8 64, 32 65 C28.2 64, 25.5 59, 25.5 53.5 C25.5 47.5, 29 42.5, 32 37 Z"
          fill={tier.core}
        />
      </svg>
    </span>
  );
};

interface InteractiveStreakFlameProps {
  stats: WeeklyFlameStats;
  compareLabel?: string;
}

export const InteractiveStreakFlame: React.FC<InteractiveStreakFlameProps> = ({
  stats,
  compareLabel,
}) => {
  const [hovered, setHovered] = useState(false);
  const [tiltDeg, setTiltDeg] = useState(0);
  const [flareKey, setFlareKey] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [previewTierIdx, setPreviewTierIdx] = useState<number | null>(null);

  const activeTier = previewTierIdx !== null ? FLAME_TIERS[previewTierIdx] : stats.tier;

  const handlePointerMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width - 0.5;
    setTiltDeg(relX * 14);
  };

  const handleLeave = () => {
    setHovered(false);
    setTiltDeg(0);
  };

  const handleClick = () => {
    setFlareKey((k) => k + 1);
    setPreviewTierIdx(null);
    setSheetOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        onMouseEnter={() => setHovered(true)}
        onMouseMove={handlePointerMove}
        onMouseLeave={handleLeave}
        aria-label={`Weekly flame intensity: ${stats.tier.label} (score ${stats.score}). Tap to inspect weekly flame tiers.`}
        title={`${stats.tier.label} Flame · Weekly score ${stats.score}`}
        className="pressable relative min-w-[56px] min-h-[64px] inline-flex items-center justify-center rounded-[16px] cursor-pointer focus-visible:outline-2"
      >
        <FlameSvg
          tier={stats.tier}
          size={50}
          excited={hovered}
          tiltDeg={tiltDeg}
          flareKey={flareKey}
          flicker
        />
      </button>

      <BottomSheet
        open={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setPreviewTierIdx(null);
        }}
        title={`${activeTier.label} Flame`}
        subtitle={
          previewTierIdx !== null && previewTierIdx !== stats.tier.index
            ? `Previewing stage ${activeTier.index + 1} of 6 · Your live tier is ${stats.tier.label}`
            : compareLabel
              ? `${compareLabel} · Weekly score ${stats.score}`
              : `Stage ${stats.tier.index + 1} of 6 · Weekly score ${stats.score}`
        }
      >
        <div className="flex flex-col gap-5">
          {/* Interactive Hero Flame Preview Stage */}
          <div className="rounded-[20px] bg-[var(--surface-1)] py-6 px-4 flex flex-col items-center gap-4">
            <button
              type="button"
              onClick={() => setFlareKey((k) => k + 1)}
              aria-label="Tap flame to flare"
              className="min-w-[84px] min-h-[96px] inline-flex items-center justify-center cursor-pointer"
            >
              <FlameSvg tier={activeTier} size={74} excited flareKey={flareKey} flicker={false} />
            </button>

            <div className="w-full flex flex-col gap-2">
              <div className="flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
                <span>
                  {stats.nextTier
                    ? `Next: ${stats.nextTier.label} (${stats.nextTier.minScore}+ pts)`
                    : 'Peak flame reached'}
                </span>
                <span className="font-normal text-[var(--c-streak)] tabular-nums">
                  {stats.progressToNextPct}
                  <span className="text-[12px] text-[var(--text-secondary)] ml-0.5">%</span>
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[var(--surface-2)] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${stats.progressToNextPct}%`,
                    backgroundColor: 'var(--c-streak)',
                  }}
                />
              </div>
            </div>
          </div>

          {/* 6-Color Flame Spectrum Selector */}
          <div className="flex flex-col gap-2">
            <span className="px-1 text-[13px] font-medium text-[var(--text-secondary)]">
              Flame Progression (tap to preview)
            </span>
            <div className="rounded-[20px] bg-[var(--surface-1)] p-2 grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {FLAME_TIERS.map((tier) => {
                const isLive = tier.index === stats.tier.index;
                const isSelected = activeTier.index === tier.index;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => {
                      setPreviewTierIdx(tier.index);
                      setFlareKey((k) => k + 1);
                    }}
                    className={`pressable min-h-[56px] px-1.5 py-2 rounded-[12px] flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[var(--surface-2)]' : 'hover:bg-[var(--surface-2)]/60'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full shrink-0"
                      style={{ backgroundColor: tier.mid }}
                    />
                    <span className="text-[12px] leading-[14px] font-medium text-[var(--text-primary)] text-center">
                      {tier.label.split(' ')[0]}
                    </span>
                    {isLive && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[var(--c-streak)]"
                        aria-label="Current tier"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Weekly Stats Breakdown (Apple Grouped Inset List) */}
          <div className="flex flex-col gap-2">
            <span className="px-1 text-[13px] font-medium text-[var(--text-secondary)]">
              Weekly Stats Driving Flame
            </span>
            <div className="rounded-[20px] bg-[var(--surface-1)] divide-y divide-[var(--separator)]">
              <div className="px-4 min-h-[48px] flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-[15px] text-[var(--text-secondary)]">
                  <span className="w-2 h-2 rounded-full bg-[var(--c-volume)]" aria-hidden="true" />
                  Weekly Volume
                </span>
                <span className="text-[15px] font-medium text-[var(--c-volume)] tabular-nums">
                  {stats.volumeTons.toFixed(1)}
                  <span className="text-[12px] font-normal text-[var(--text-secondary)] ml-0.5">
                    t
                  </span>
                </span>
              </div>
              <div className="px-4 min-h-[48px] flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-[15px] text-[var(--text-secondary)]">
                  <span className="w-2 h-2 rounded-full bg-[var(--muscle-warm)]" aria-hidden="true" />
                  Muscle Stimulus Hits
                </span>
                <span className="text-[15px] font-normal text-[var(--text-primary)] tabular-nums">
                  {stats.muscleHits}
                  <span className="text-[12px] text-[var(--text-secondary)] ml-0.5">x</span>
                </span>
              </div>
              <div className="px-4 min-h-[48px] flex items-center justify-between">
                <span className="text-[15px] text-[var(--text-secondary)]">Sessions (Last 7d)</span>
                <span className="text-[15px] font-normal text-[var(--text-primary)] tabular-nums">
                  {stats.weeklySessions}{' '}
                  <span className="text-[12px] text-[var(--text-secondary)]">/ 7</span>
                </span>
              </div>
              <div className="px-4 min-h-[48px] flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-[15px] text-[var(--text-secondary)]">
                  <span className="w-2 h-2 rounded-full bg-[var(--c-streak)]" aria-hidden="true" />
                  Weekly Flame Score
                </span>
                <span className="text-[15px] font-medium text-[var(--c-streak)] tabular-nums">
                  {stats.score}
                  <span className="text-[12px] font-normal text-[var(--text-secondary)] ml-1">
                    pts
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </BottomSheet>
    </>
  );
};
