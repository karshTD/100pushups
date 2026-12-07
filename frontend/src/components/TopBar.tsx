import React from 'react';
import { Activity, ChevronLeft, ChevronRight, LayoutGrid, NotebookPen, UserCircle2, Utensils } from 'lucide-react';
import { shiftIsoDate } from '../data/telemetry';
import type { AppTab, ProfileMode } from '../types';
import { SegmentedControl } from './SegmentedControl';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  profile: ProfileMode;
  onProfileChange: (profile: ProfileMode) => void;
  userALabel: string;
  userBLabel: string;
  notesOpen: boolean;
  onToggleNotes: () => void;
  selectedDate: string;
  todayDate: string;
  onDateChange: (nextDate: string) => void;
}

function getSingleInitial(label: string, fallback: string): string {
  const clean = label.trim();
  if (!clean) return fallback;
  if (clean.toLowerCase() === 'user a') return 'A';
  if (clean.toLowerCase() === 'user b') return 'B';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function getShortChar(label: string, fallback: string): string {
  const clean = label.trim();
  if (!clean) return fallback;
  if (clean.toLowerCase() === 'user a') return 'A';
  if (clean.toLowerCase() === 'user b') return 'B';
  return clean[0].toUpperCase();
}

const NAV_ITEMS: { id: AppTab; label: string; Icon: React.FC<{ className?: string; strokeWidth?: number }> }[] = [
  { id: 'today', label: 'Today', Icon: LayoutGrid },
  { id: 'body', label: 'Body', Icon: Activity },
  { id: 'nutrition', label: 'Nutrition', Icon: Utensils },
  { id: 'profile', label: 'Profile', Icon: UserCircle2 },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  profile,
  onProfileChange,
  userALabel,
  userBLabel,
  notesOpen,
  onToggleNotes,
  selectedDate,
  todayDate,
  onDateChange,
}) => {
  const isToday = selectedDate >= todayDate;
  const charA = getShortChar(userALabel, 'A');
  const charB = getShortChar(userBLabel, 'B');
  const profileOptions: { value: ProfileMode; label: string }[] = [
    { value: 'userA', label: userALabel || 'User A' },
    { value: 'userB', label: userBLabel || 'User B' },
    { value: 'compare', label: `${charA}/${charB}` },
  ];

  const avatarInitials =
    profile === 'userA'
      ? getSingleInitial(userALabel, 'A')
      : profile === 'userB'
        ? getSingleInitial(userBLabel, 'B')
        : `${charA}${charB}`;

  return (
    <>
      {/* Slim Sticky Top Bar */}
      <header className="sticky top-0 z-30 w-full bg-[var(--surface-bar)] backdrop-blur-xl border-b border-[var(--separator)]">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 min-h-16 py-2 xl:py-0 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2.5 sm:gap-3">
          {/* Left: Brand Wordmark with Barbell Background Strikethrough */}
          <button
            type="button"
            onClick={() => onSelectTab('today')}
            className="order-1 pressable group relative min-h-[44px] px-4 inline-flex items-center justify-center text-left cursor-pointer shrink-0 select-none"
            aria-label="Go to Today overview"
          >
            {/* Barbell striking horizontally behind the text */}
            <svg
              className="pointer-events-none absolute inset-0 w-full h-full"
              viewBox="0 0 176 44"
              preserveAspectRatio="none"
              fill="none"
              aria-hidden="true"
            >
              {/* Bar shaft running horizontally through the center */}
              <rect
                x="4"
                y="20.5"
                width="168"
                height="3"
                rx="1.5"
                className="fill-black/15 dark:fill-white/20"
              />
              {/* Left outer collar & weight plates */}
              <rect
                x="5"
                y="14"
                width="3.5"
                height="16"
                rx="1.5"
                className="fill-[var(--accent)]/45 dark:fill-[var(--accent)]/55"
              />
              <rect
                x="10"
                y="9"
                width="5"
                height="26"
                rx="2"
                className="fill-[var(--accent)]/35 dark:fill-[var(--accent)]/45"
              />
              <rect
                x="16.5"
                y="16"
                width="2.5"
                height="12"
                rx="1"
                className="fill-black/20 dark:fill-white/25"
              />
              {/* Right inner collar & weight plates */}
              <rect
                x="157"
                y="16"
                width="2.5"
                height="12"
                rx="1"
                className="fill-black/20 dark:fill-white/25"
              />
              <rect
                x="161"
                y="9"
                width="5"
                height="26"
                rx="2"
                className="fill-[var(--accent-red)]/35 dark:fill-[var(--accent-red)]/45"
              />
              <rect
                x="167.5"
                y="14"
                width="3.5"
                height="16"
                rx="1.5"
                className="fill-[var(--accent-red)]/45 dark:fill-[var(--accent-red)]/55"
              />
            </svg>

            <span className="relative z-10 text-[18px] leading-[22px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] drop-shadow-[0_1px_4px_var(--bg-canvas)]">
              <span className="font-mono">100</span>pushups
            </span>
          </button>

          {/* Center: Desktop Primary Navigation */}
          <nav
            aria-label="Primary navigation"
            className="order-3 xl:order-2 hidden md:flex items-center gap-1"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`pressable min-h-[44px] px-3.5 rounded-[12px] text-[15px] cursor-pointer whitespace-nowrap border transition-all ${
                    active
                      ? 'font-semibold text-[var(--text-primary)] bg-white/65 dark:bg-white/[0.10] backdrop-blur-xl backdrop-saturate-150 border-black/[0.07] dark:border-white/[0.15] shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_4px_14px_rgba(0,0,0,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_18px_rgba(0,0,0,0.34)]'
                      : 'font-normal text-[var(--text-secondary)] border-transparent hover:text-[var(--text-primary)] hover:bg-white/40 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Global Date Navigator */}
          <div
            role="group"
            aria-label="Global date navigator"
            className="order-4 xl:order-3 w-full xl:w-auto flex items-center justify-center"
          >
            <div className="inline-flex items-center gap-1 px-1.5 py-1 rounded-[12px] bg-[var(--surface-1)] border border-[var(--separator)]">
              <button
                type="button"
                onClick={() => onDateChange(shiftIsoDate(selectedDate, -1))}
                aria-label="Previous day"
                title="Previous day"
                className="pressable min-w-[34px] min-h-[34px] rounded-[9px] inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" strokeWidth={2.1} />
              </button>

              <input
                type="date"
                aria-label="Selected date"
                max={todayDate}
                value={selectedDate}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val && val <= todayDate) {
                    onDateChange(val);
                  }
                }}
                className="min-h-[34px] px-1.5 bg-transparent text-[13px] font-mono font-medium text-[var(--text-primary)] tabular-nums focus:outline-none cursor-pointer"
              />

              <button
                type="button"
                disabled={isToday}
                onClick={() => {
                  const next = shiftIsoDate(selectedDate, 1);
                  if (next <= todayDate) {
                    onDateChange(next);
                  }
                }}
                aria-label="Next day"
                title="Next day"
                className="pressable min-w-[34px] min-h-[34px] rounded-[9px] inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" strokeWidth={2.1} />
              </button>

              <button
                type="button"
                onClick={() => onDateChange(todayDate)}
                disabled={isToday}
                aria-label="Jump to Today"
                className={`pressable min-h-[30px] px-2.5 rounded-[8px] text-[12px] font-semibold transition-colors cursor-pointer ${
                  isToday
                    ? 'bg-[var(--surface-2)] text-[var(--text-secondary)] cursor-default'
                    : 'bg-[var(--accent)] text-[var(--accent-on)] hover:brightness-105'
                }`}
              >
                Today
              </button>
            </div>
          </div>

          {/* Right: Glowing Training Notes Toggle + Profile Switcher + Desktop Profile Avatar */}
          <div className="order-2 xl:order-4 flex items-center gap-2.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleNotes}
              aria-label={notesOpen ? 'Close Training Notes' : 'Open Training Notes'}
              aria-pressed={notesOpen}
              title="Training Notes"
              className={`pressable w-11 h-11 min-w-[44px] min-h-[44px] rounded-[12px] inline-flex items-center justify-center shrink-0 cursor-pointer border transition-colors ${
                notesOpen
                  ? 'bg-[var(--accent-orange)]/20 dark:bg-[var(--accent-orange)]/24 border-[var(--accent-orange)]/45 text-[var(--accent-orange)]'
                  : 'bg-[var(--accent-orange)]/10 dark:bg-[var(--accent-orange)]/14 border-[var(--accent-orange)]/22 hover:bg-[var(--accent-orange)]/16 dark:hover:bg-[var(--accent-orange)]/20 text-[var(--accent-orange)]'
              }`}
            >
              <NotebookPen
                className="w-[20px] h-[20px]"
                strokeWidth={2}
                aria-hidden="true"
              />
            </button>

            <SegmentedControl
              options={profileOptions}
              value={profile}
              onChange={onProfileChange}
              ariaLabel="Profile switcher"
              size="compact"
            />

            <button
              type="button"
              onClick={() => onSelectTab('profile')}
              aria-label={`Open Profile (${avatarInitials})`}
              aria-current={activeTab === 'profile' ? 'page' : undefined}
              className={`pressable hidden md:inline-flex items-center justify-center w-11 h-11 rounded-full text-[13px] font-semibold cursor-pointer shrink-0 transition-colors ${
                activeTab === 'profile'
                  ? 'bg-[var(--accent)] text-[var(--accent-on)]'
                  : 'bg-[var(--surface-1)] text-[var(--text-primary)] hover:bg-[var(--surface-2)]'
              }`}
            >
              {avatarInitials}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--surface-bar)] backdrop-blur-xl border-t border-[var(--separator)]"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="grid grid-cols-4 max-w-[540px] mx-auto px-2">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`pressable min-h-[56px] py-1.5 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                }`}
              >
                <Icon className="w-[22px] h-[22px]" strokeWidth={active ? 2.2 : 1.75} />
                <span className="text-[12px] leading-[14px] font-medium">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
