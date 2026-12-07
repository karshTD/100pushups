import React, { useMemo, useState } from 'react';
import { getExerciseShortLabel } from '../data/telemetry';
import type {
  ExerciseCatalogItem,
  ExerciseKey,
  Granularity,
  ProfileMode,
  ProgressionPoint,
  UserTelemetry,
} from '../types';
import { SegmentedControl } from './SegmentedControl';

interface ProgressionChartProps {
  profile: ProfileMode;
  exercise: ExerciseKey;
  granularity: Granularity;
  onExerciseChange: (exercise: ExerciseKey) => void;
  onGranularityChange: (granularity: Granularity) => void;
  userA: UserTelemetry;
  userB: UserTelemetry;
  customExercises: ExerciseCatalogItem[];
}

interface ProgressionCardFaceProps {
  faceGranularity: Granularity;
  activeGranularity: Granularity;
  isVisible: boolean;
  profile: ProfileMode;
  activeExercise: ExerciseKey;
  availableExercises: ExerciseKey[];
  segmentedExercises: ExerciseKey[];
  hasOverflow: boolean;
  mergedLabels: Record<ExerciseKey, string>;
  customExercises: ExerciseCatalogItem[];
  userA: UserTelemetry;
  userB: UserTelemetry;
  onExerciseChange: (exercise: ExerciseKey) => void;
  onGranularityChange: (granularity: Granularity) => void;
}

const ProgressionCardFace: React.FC<ProgressionCardFaceProps> = ({
  faceGranularity,
  activeGranularity,
  isVisible,
  profile,
  activeExercise,
  availableExercises,
  segmentedExercises,
  hasOverflow,
  mergedLabels,
  customExercises,
  userA,
  userB,
  onExerciseChange,
  onGranularityChange,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const isCompare = profile === 'compare';

  const dataA: ProgressionPoint[] =
    userA.progression[activeExercise]?.[faceGranularity] ?? [];
  const dataB: ProgressionPoint[] =
    userB.progression[activeExercise]?.[faceGranularity] ?? [];
  const primary = profile === 'userB' ? dataB : dataA;
  const fallbackPrimary = primary.length > 0 ? primary : dataB;

  const latestPoint = fallbackPrimary[fallbackPrimary.length - 1];
  const firstPoint = fallbackPrimary[0];
  const deltaKg =
    latestPoint && firstPoint
      ? Number((latestPoint.w - firstPoint.w).toFixed(1))
      : 0;

  const displayedPoint =
    hoverIdx !== null && fallbackPrimary[hoverIdx] ? fallbackPrimary[hoverIdx] : latestPoint;
  const displayedPointB =
    isCompare && hoverIdx !== null && dataB[hoverIdx]
      ? dataB[hoverIdx]
      : isCompare
        ? dataB[dataB.length - 1]
        : null;

  const allWeights = isCompare
    ? [...dataA.map((d) => d.w), ...dataB.map((d) => d.w)]
    : fallbackPrimary.map((d) => d.w);

  const minW = allWeights.length > 0 ? Math.max(0, Math.floor(Math.min(...allWeights) - 4)) : 0;
  const maxW = allWeights.length > 0 ? Math.ceil(Math.max(...allWeights) + 4) : 100;
  const rangeW = Math.max(1, maxW - minW);

  const W = 560;
  const H = 230;
  const padLeft = 40;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 30;
  const plotW = W - padLeft - padRight;
  const plotH = H - padTop - padBottom;
  const baselineY = padTop + plotH;

  const xAt = (idx: number, len: number) =>
    len <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (len - 1)) * plotW;
  const yAt = (w: number) => padTop + plotH - ((w - minW) / rangeW) * plotH;

  const buildPath = (pts: ProgressionPoint[]) =>
    pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i, pts.length).toFixed(1)} ${yAt(p.w).toFixed(1)}`)
      .join(' ');

  const buildArea = (pts: ProgressionPoint[]) => {
    if (pts.length < 2) return '';
    const line = buildPath(pts);
    const lastX = xAt(pts.length - 1, pts.length).toFixed(1);
    const firstX = xAt(0, pts.length).toFixed(1);
    return `${line} L ${lastX} ${baselineY} L ${firstX} ${baselineY} Z`;
  };

  const yTickValues = [minW, minW + rangeW / 2, maxW];
  const yTicks = yTickValues.map((val) => ({ val, y: yAt(val) }));
  const gradientId = `strengthAccentFill-${faceGranularity}`;
  const facePosClass = faceGranularity === 'week' ? 'flip-face-back' : 'flip-face-front';

  return (
    <div
      aria-hidden={!isVisible}
      onMouseLeave={() => setHoverIdx(null)}
      className={`flip-face ${facePosClass} ${
        isVisible ? 'pointer-events-auto' : 'pointer-events-none'
      } h-full rounded-[22px] pt-5 pb-4 flex flex-col gap-5 overflow-hidden bg-[var(--surface-1)] border border-[var(--separator)]`}
    >
      {/* Card Header: Headline Value + Controls */}
      <div className="px-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="text-[13px] font-medium text-[var(--text-secondary)]">
              {getExerciseShortLabel(activeExercise, mergedLabels, customExercises)} progression ·{' '}
              {faceGranularity === 'week' ? 'Weekly' : 'Session'}
            </span>
            <div className="flex items-baseline gap-2.5 mt-0.5 flex-wrap">
              <span className="inline-flex items-baseline text-[34px] leading-[40px] font-light tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
                {displayedPoint ? (
                  <>
                    {displayedPoint.w}
                    <span className="text-[20px] leading-none font-normal text-[var(--text-secondary)] ml-1">
                      kg
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </span>
              {displayedPoint && (
                <span className="text-[15px] font-normal text-[var(--text-secondary)] tabular-nums">
                  × {displayedPoint.r}
                  {hoverIdx === null && deltaKg !== 0 ? (
                    <>
                      {' '}
                      · {deltaKg > 0 ? '+' : ''}
                      {deltaKg}
                      <span className="text-[12px] text-[var(--text-secondary)] ml-0.5">kg</span>
                    </>
                  ) : (
                    ` · ${displayedPoint.l}`
                  )}
                </span>
              )}
              {displayedPointB && (
                <span className="text-[13px] font-normal text-[var(--accent-red)] tabular-nums">
                  {userB.label}: {displayedPointB.w}
                  <span className="text-[12px] text-[var(--text-secondary)] ml-0.5">kg</span> ×{' '}
                  {displayedPointB.r}
                </span>
              )}
            </div>
          </div>

          {/* Unified SegmentedControl: Session / Weekly */}
          <SegmentedControl<Granularity>
            ariaLabel="Chart time granularity"
            size="compact"
            value={activeGranularity}
            disabled={!isVisible}
            tabbable={isVisible}
            onChange={(g) => {
              setHoverIdx(null);
              onGranularityChange(g);
            }}
            options={[
              { value: 'session', label: 'Session' },
              { value: 'week', label: 'Weekly' },
            ]}
          />
        </div>

        {/* Unified SegmentedControl: Bench / Squat / Curl (+ overflow select) */}
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl<ExerciseKey>
            ariaLabel="Select exercise"
            size="compact"
            value={activeExercise}
            disabled={!isVisible}
            tabbable={isVisible}
            onChange={(ex) => {
              setHoverIdx(null);
              onExerciseChange(ex);
            }}
            options={segmentedExercises.map((key) => ({
              value: key,
              label: getExerciseShortLabel(key, mergedLabels, customExercises),
            }))}
          />

          {hasOverflow && (
            <select
              aria-label="More logged exercises"
              value={activeExercise}
              tabIndex={isVisible ? 0 : -1}
              disabled={!isVisible}
              onChange={(e) => {
                setHoverIdx(null);
                onExerciseChange(e.target.value);
              }}
              className="min-h-[44px] px-3 rounded-[12px] bg-[var(--surface-2)] text-[var(--text-primary)] text-[13px] font-medium cursor-pointer"
            >
              {availableExercises.map((key) => (
                <option
                  key={key}
                  value={key}
                  className="bg-[var(--surface-1)] text-[var(--text-primary)]"
                >
                  {getExerciseShortLabel(key, mergedLabels, customExercises)}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Full-Bleed Chart Stage */}
      <div className="relative w-full h-[230px]">
        <svg
          key={`${activeExercise}-${faceGranularity}-${profile}`}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-full overflow-visible"
          role="img"
          aria-label={`${getExerciseShortLabel(activeExercise, mergedLabels, customExercises)} ${faceGranularity} strength progression`}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--c-volume)" stopOpacity="0.15" />
              <stop offset="100%" stopColor="var(--c-volume)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Light Horizontal Gridlines & 13px Axis Labels */}
          <g className="pointer-events-none">
            {yTicks.map((tick, idx) => (
              <g key={`y-${idx}`}>
                <line
                  x1={padLeft}
                  y1={tick.y}
                  x2={W - padRight}
                  y2={tick.y}
                  stroke={idx === 0 ? 'var(--axis-line)' : 'var(--grid-line)'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={tick.y + 4}
                  textAnchor="end"
                  fill="var(--text-secondary)"
                  fontSize="13"
                  fontFamily="var(--font-sans)"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {tick.val % 1 === 0 ? tick.val.toFixed(0) : tick.val.toFixed(1)}
                </text>
              </g>
            ))}

            {fallbackPrimary.map((d, i) => {
              const labelStep =
                fallbackPrimary.length > 8 ? Math.ceil(fallbackPrimary.length / 6) : 1;
              if (
                i !== 0 &&
                i !== fallbackPrimary.length - 1 &&
                i % labelStep !== 0
              ) {
                return null;
              }
              return (
                <text
                  key={`x-${d.l}-${i}`}
                  x={xAt(i, fallbackPrimary.length)}
                  y={H - 6}
                  textAnchor="middle"
                  fill="var(--text-secondary)"
                  fontSize="13"
                  fontFamily="var(--font-sans)"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {d.l}
                </text>
              );
            })}
          </g>

          {/* Subtle Area Fill (15% to 0%) + Single Volume Metric Line */}
          {fallbackPrimary.length > 1 && (
            <>
              <path
                d={buildArea(fallbackPrimary)}
                fill={`url(#${gradientId})`}
                className="chart-area-fade"
              />
              <path
                d={buildPath(fallbackPrimary)}
                fill="none"
                stroke="var(--c-volume)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="chart-line-draw"
              />
            </>
          )}

          {/* Secondary Compare Line (A/B mode only) */}
          {isCompare && dataB.length > 1 && (
            <path
              d={buildPath(dataB)}
              fill="none"
              stroke="var(--accent-red)"
              strokeWidth="2"
              strokeDasharray="4 4"
              strokeLinecap="round"
            />
          )}

          {/* Hover Vertical Hairline + Hover-Only Dot */}
          {hoverIdx !== null && fallbackPrimary[hoverIdx] && (
            <g className="pointer-events-none">
              <line
                x1={xAt(hoverIdx, fallbackPrimary.length)}
                y1={padTop}
                x2={xAt(hoverIdx, fallbackPrimary.length)}
                y2={baselineY}
                stroke="var(--axis-line)"
                strokeWidth="1"
              />
              <circle
                cx={xAt(hoverIdx, fallbackPrimary.length)}
                cy={yAt(fallbackPrimary[hoverIdx].w)}
                r="5.5"
                fill="var(--surface-1)"
                stroke="var(--c-volume)"
                strokeWidth="2.5"
              />
              {isCompare && dataB[hoverIdx] && (
                <circle
                  cx={xAt(hoverIdx, dataB.length)}
                  cy={yAt(dataB[hoverIdx].w)}
                  r="5"
                  fill="var(--surface-1)"
                  stroke="var(--accent-red)"
                  strokeWidth="2.2"
                />
              )}
            </g>
          )}

          {/* Single-point fallback dot if brand-new exercise has only 1 entry */}
          {fallbackPrimary.length === 1 && (
            <circle
              cx={xAt(0, 1)}
              cy={yAt(fallbackPrimary[0].w)}
              r="5"
              fill="var(--c-volume)"
              className="pointer-events-none"
            />
          )}

          {/* Full-Height Interactive Scrub/Hover Hit Targets */}
          {fallbackPrimary.map((d, i) => {
            const cx = xAt(i, fallbackPrimary.length);
            const sliceW =
              fallbackPrimary.length > 1 ? plotW / (fallbackPrimary.length - 1) : plotW;
            return (
              <rect
                key={`hit-${d.l}-${i}`}
                x={Math.max(padLeft, cx - sliceW / 2)}
                y={padTop}
                width={sliceW}
                height={plotH}
                fill="transparent"
                className="cursor-crosshair focus:outline-none"
                tabIndex={isVisible ? 0 : -1}
                role="button"
                aria-label={`${d.l}: ${d.w} kg × ${d.r}`}
                onMouseEnter={() => setHoverIdx(i)}
                onFocus={() => setHoverIdx(i)}
                onClick={() => setHoverIdx(i)}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
};

export const ProgressionChart: React.FC<ProgressionChartProps> = ({
  profile,
  exercise,
  granularity,
  onExerciseChange,
  onGranularityChange,
  userA,
  userB,
  customExercises,
}) => {
  const mergedLabels = useMemo(
    () => ({ ...userA.exerciseLabels, ...userB.exerciseLabels }),
    [userA.exerciseLabels, userB.exerciseLabels]
  );

  const availableExercises = useMemo(() => {
    const keys =
      profile === 'userB'
        ? Object.keys(userB.progression)
        : profile === 'compare'
          ? Array.from(
              new Set([...Object.keys(userA.progression), ...Object.keys(userB.progression)])
            )
          : Object.keys(userA.progression);
    return keys.length > 0 ? keys : ['bench'];
  }, [profile, userA.progression, userB.progression]);

  const activeExercise = availableExercises.includes(exercise)
    ? exercise
    : availableExercises[0];

  const segmentedExercises = useMemo(() => {
    const base = availableExercises.slice(0, 3);
    if (!base.includes(activeExercise)) {
      return [...base.slice(0, 2), activeExercise];
    }
    return base;
  }, [availableExercises, activeExercise]);

  const hasOverflow = availableExercises.length > 3;

  return (
    <section className="h-full flip-scene">
      <div className={`flip-card h-full ${granularity === 'week' ? 'is-flipped' : ''}`}>
        <ProgressionCardFace
          faceGranularity="session"
          activeGranularity={granularity}
          isVisible={granularity === 'session'}
          profile={profile}
          activeExercise={activeExercise}
          availableExercises={availableExercises}
          segmentedExercises={segmentedExercises}
          hasOverflow={hasOverflow}
          mergedLabels={mergedLabels}
          customExercises={customExercises}
          userA={userA}
          userB={userB}
          onExerciseChange={onExerciseChange}
          onGranularityChange={onGranularityChange}
        />
        <ProgressionCardFace
          faceGranularity="week"
          activeGranularity={granularity}
          isVisible={granularity === 'week'}
          profile={profile}
          activeExercise={activeExercise}
          availableExercises={availableExercises}
          segmentedExercises={segmentedExercises}
          hasOverflow={hasOverflow}
          mergedLabels={mergedLabels}
          customExercises={customExercises}
          userA={userA}
          userB={userB}
          onExerciseChange={onExerciseChange}
          onGranularityChange={onGranularityChange}
        />
      </div>
    </section>
  );
};
