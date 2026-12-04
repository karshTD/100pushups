import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { toDateKey } from '../data/telemetry';
import type { ProfileMode, UserId } from '../types';

interface StreakCalendarProps {
  profile: ProfileMode;
  activeUserId?: UserId;
  gymDaysActive?: string[];
  gymDaysA: string[];
  gymDaysB: string[];
  labelA?: string;
  labelB?: string;
  onToggleGymDay: (userId: UserId, dateKey: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const StreakCalendar: React.FC<StreakCalendarProps> = ({
  profile,
  activeUserId,
  gymDaysActive,
  gymDaysA,
  gymDaysB,
  labelA = 'User A',
  labelB = 'User B',
  onToggleGymDay,
}) => {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateKey(today), [today]);

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  const setA = useMemo(() => new Set(gymDaysA), [gymDaysA]);
  const setB = useMemo(() => new Set(gymDaysB), [gymDaysB]);
  const setActiveProp = useMemo(
    () => (gymDaysActive ? new Set(gymDaysActive) : null),
    [gymDaysActive]
  );

  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDayOfMonth; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const isCurrentMonth =
    viewYear === today.getFullYear() && viewMonth === today.getMonth();

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (isCurrentMonth) return;
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const isCompare = profile === 'compare';
  const activeSet = setActiveProp ?? (profile === 'userB' ? setB : setA);
  const toggleTargetId: UserId = activeUserId ?? (profile === 'userB' ? 'userB' : 'userA');
  const activeDotColor = 'bg-[var(--c-streak)]';

  return (
    <div className="rounded-[20px] bg-[var(--surface-1)] p-4 flex flex-col gap-3">
      {/* Month Header */}
      <div className="flex items-center justify-between">
        <span className="text-[17px] font-semibold text-[var(--text-primary)]">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Previous month"
            className="pressable w-[44px] h-[44px] inline-flex items-center justify-center rounded-[12px] text-[var(--text-primary)] hover:bg-[var(--surface-2)] cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={handleNextMonth}
            disabled={isCurrentMonth}
            aria-label="Next month"
            className="pressable w-[44px] h-[44px] inline-flex items-center justify-center rounded-[12px] text-[var(--text-primary)] hover:bg-[var(--surface-2)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Weekday Row */}
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((day) => (
          <span
            key={day}
            className="text-[12px] font-medium text-[var(--text-secondary)] py-1 select-none"
          >
            {day.slice(0, 1)}
          </span>
        ))}
      </div>

      {/* Day Grid (>=44px hit targets) */}
      <div className="grid grid-cols-7 gap-1">
        {cells.map((dayNum, idx) => {
          if (dayNum === null) {
            return <span key={`empty-${idx}`} className="min-h-[44px]" />;
          }

          const dateObj = new Date(viewYear, viewMonth, dayNum);
          const key = toDateKey(dateObj);
          const isToday = key === todayKey;
          const isFuture = key > todayKey;
          const hitA = setA.has(key);
          const hitB = setB.has(key);
          const hitActive = activeSet.has(key);
          const canToggle = !isCompare && !isFuture;

          return (
            <button
              key={key}
              type="button"
              disabled={!canToggle}
              onClick={() => {
                if (canToggle) {
                  onToggleGymDay(toggleTargetId, key);
                }
              }}
              aria-label={`${MONTH_NAMES[viewMonth]} ${dayNum}, ${viewYear}${
                isCompare
                  ? ` — ${labelA} ${hitA ? 'gym' : 'rest'}, ${labelB} ${hitB ? 'gym' : 'rest'}`
                  : hitActive
                    ? ' — Gym day, tap to unmark'
                    : isFuture
                      ? ''
                      : ' — Rest day, tap to mark gym'
              }`}
              className={`pressable min-h-[44px] rounded-[12px] flex flex-col items-center justify-center gap-1 transition-colors ${
                isToday
                  ? 'bg-[var(--surface-2)] text-[var(--text-primary)] font-semibold'
                  : isFuture
                    ? 'text-[var(--text-tertiary)]/50 cursor-default'
                    : canToggle
                      ? 'text-[var(--text-primary)] hover:bg-[var(--surface-2)] cursor-pointer'
                      : 'text-[var(--text-primary)] cursor-default'
              }`}
            >
              <span className="text-[14px] leading-none tabular-nums">
                {dayNum}
              </span>
              <span className="h-1.5 flex items-center justify-center gap-1">
                {isCompare ? (
                  <>
                    {hitA && <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />}
                    {hitB && <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-red)]" />}
                  </>
                ) : (
                  hitActive && <span className={`w-1.5 h-1.5 rounded-full ${activeDotColor}`} />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Caption */}
      <div className="pt-2 border-t border-[var(--separator)] flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
        {isCompare ? (
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--accent)]" /> {labelA}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--accent-red)]" /> {labelB}
            </span>
          </div>
        ) : (
          <span className="inline-flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${activeDotColor}`} />
            <span>Tap any past day to mark or clear a gym session</span>
          </span>
        )}
      </div>
    </div>
  );
};
