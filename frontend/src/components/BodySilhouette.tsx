import React, { useRef, useState } from 'react';
import { Calendar, Dumbbell } from 'lucide-react';
import { getWeeklyFlameStats, resolveStreakTierVisual } from '../data/telemetry';
import type { AnatomyView, MuscleId, ProfileMode, UserId, UserTelemetry } from '../types';
import { BottomSheet } from './AppleControls';
import { SegmentedControl } from './SegmentedControl';
import { StreakCalendar } from './StreakCalendar';
import { formatStreakPointsSummary, InteractiveStreakFlame } from './StreakFlame';

interface BodySilhouetteProps {
  profile: ProfileMode;
  anatomyView: AnatomyView;
  onAnatomyViewChange: (view: AnatomyView) => void;
  userA: UserTelemetry;
  userB: UserTelemetry;
  selectedDate: string;
  onSelectMuscle: (userId: UserId, muscle: MuscleId) => void;
  onOpenWorkoutModal: () => void;
  onToggleGymDay: (userId: UserId, dateKey: string) => void;
  heroLayout?: 'wide' | 'focused' | 'compact';
}

interface HoveredMuscleState {
  userId: UserId;
  muscleId: MuscleId;
  x: number;
  y: number;
}

const MESO_BODY_OUTLINE =
  'M 111 42 L 109 53 C 102 56, 86 60, 74 63 C 63 66, 58 76, 57 90 C 55 106, 53 122, 51 138 C 48 156, 44 172, 42 186 C 41 193, 44 198, 49 198 C 53 198, 56 193, 57 186 C 60 172, 64 156, 68 138 C 71 124, 74 112, 76 102 C 79 116, 84 134, 88 152 C 89 160, 84 170, 83 182 C 80 202, 82 228, 86 250 C 87 260, 83 276, 85 294 C 87 310, 91 324, 92 336 C 92 341, 86 344, 86 347 C 86 350, 96 351, 102 349 C 106 348, 107 343, 106 336 C 105 322, 108 304, 109 286 C 110 270, 108 258, 109 248 C 111 230, 115 212, 118 198 Q 120 195, 122 198 C 125 212, 129 230, 131 248 C 132 258, 130 270, 131 286 C 132 304, 135 322, 134 336 C 133 343, 134 348, 138 349 C 144 351, 154 350, 154 347 C 154 344, 148 341, 148 336 C 149 324, 153 310, 155 294 C 157 276, 153 260, 154 250 C 158 228, 160 202, 157 182 C 156 170, 151 160, 152 152 C 156 134, 161 116, 164 102 C 166 112, 169 124, 172 138 C 176 156, 180 172, 183 186 C 184 193, 187 198, 191 198 C 196 198, 199 193, 198 186 C 196 172, 192 156, 189 138 C 187 122, 185 106, 183 90 C 182 76, 177 66, 166 63 C 154 60, 138 56, 131 53 L 129 42 Z';

const ENDO_BODY_OUTLINE =
  'M 108 43 L 105 53 C 96 56, 78 59, 64 64 C 51 69, 45 81, 44 97 C 42 114, 41 130, 40 146 C 39 162, 37 177, 36 190 C 36 197, 40 202, 46 202 C 51 202, 55 197, 56 190 C 58 175, 62 159, 66 142 C 69 128, 72 115, 74 106 C 72 122, 69 142, 70 160 C 71 172, 70 182, 71 194 C 72 216, 76 238, 80 256 C 81 268, 78 282, 80 298 C 82 314, 86 326, 87 336 C 87 342, 81 345, 81 348 C 81 351, 93 352, 102 350 C 107 349, 108 344, 107 336 C 107 322, 110 304, 111 286 C 112 268, 112 254, 113 242 C 115 224, 117 210, 119 200 Q 120 198, 121 200 C 123 210, 125 224, 127 242 C 128 254, 128 268, 129 286 C 130 304, 133 322, 133 336 C 132 344, 133 349, 138 350 C 147 352, 159 351, 159 348 C 159 345, 153 342, 153 336 C 154 326, 158 314, 160 298 C 162 282, 159 268, 160 256 C 164 238, 168 216, 169 194 C 170 182, 169 172, 170 160 C 171 142, 168 122, 166 106 C 168 115, 171 128, 174 142 C 178 159, 182 175, 184 190 C 185 197, 189 202, 194 202 C 200 202, 204 197, 204 190 C 203 177, 201 162, 200 146 C 199 130, 198 114, 196 97 C 195 81, 189 69, 176 64 C 162 59, 144 56, 135 53 L 132 43 Z';

function getMuscleTokenFill(hits: number): string {
  if (hits <= 0) return 'var(--muscle-cold)';
  if (hits === 1) return 'var(--muscle-warm)';
  return 'var(--muscle-peak)';
}

interface SingleSilhouetteProps {
  user: UserTelemetry;
  view: AnatomyView;
  compact: boolean;
  onHoverMuscle: (
    muscleId: MuscleId,
    e: React.MouseEvent<SVGGElement> | React.FocusEvent<SVGGElement>
  ) => void;
  onLeaveMuscle: () => void;
  onClickMuscle: (muscleId: MuscleId) => void;
}

const SingleSilhouetteSVG: React.FC<SingleSilhouetteProps> = ({
  user,
  view,
  compact,
  onHoverMuscle,
  onLeaveMuscle,
  onClickMuscle,
}) => {
  const m = user.muscles;
  const isEndo = user.metrics.bodyType === 'endomorph';
  const w = compact ? 196 : 330;
  const h = compact ? 310 : 490;

  const fillFor = (id: MuscleId) => getMuscleTokenFill(m[id].hits);

  const bindZone = (id: MuscleId) => ({
    'data-muscle': id,
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': `${user.label} ${m[id].name}: ${m[id].hits}x, last ${m[id].last}. Tap to log workout.`,
    className: 'muscle-zone focus:outline-none',
    stroke: 'var(--silhouette-inner)',
    strokeWidth: 1.2,
    onMouseEnter: (e: React.MouseEvent<SVGGElement>) => onHoverMuscle(id, e),
    onMouseMove: (e: React.MouseEvent<SVGGElement>) => onHoverMuscle(id, e),
    onMouseLeave: onLeaveMuscle,
    onFocus: (e: React.FocusEvent<SVGGElement>) => onHoverMuscle(id, e),
    onBlur: onLeaveMuscle,
    onClick: () => onClickMuscle(id),
    onKeyDown: (e: React.KeyboardEvent<SVGGElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onClickMuscle(id);
      }
    },
  });

  const bodyOutline = isEndo ? ENDO_BODY_OUTLINE : MESO_BODY_OUTLINE;

  return (
    <svg
      width={w}
      height={h}
      viewBox="0 0 240 356"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={`${user.label} ${isEndo ? 'endomorph' : 'mesomorph'} ${view} silhouette`}
      className="max-w-full h-auto select-none"
    >
      <ellipse
        cx="120"
        cy={isEndo ? 28 : 27}
        rx={isEndo ? 16 : 14}
        ry={isEndo ? 17.5 : 17}
        fill="var(--silhouette-head)"
        stroke="var(--silhouette-stroke)"
        strokeWidth="1.4"
      />
      <path
        d={bodyOutline}
        fill="var(--silhouette-fill)"
        stroke="var(--silhouette-stroke)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />

      {view === 'front' ? (
        isEndo ? (
          <>
            <g {...bindZone('shoulders')}>
              <path
                d="M 69 67 C 55 71, 48 83, 49 101 C 54 105, 64 102, 70 93 C 73 84, 74 73, 69 67 Z"
                fill={fillFor('shoulders')}
                fillOpacity="0.92"
              />
              <path
                d="M 171 67 C 185 71, 192 83, 191 101 C 186 105, 176 102, 170 93 C 167 84, 166 73, 171 67 Z"
                fill={fillFor('shoulders')}
                fillOpacity="0.92"
              />
            </g>
            <g {...bindZone('chest')}>
              <path
                d="M 76 70 C 90 66, 107 69, 117 74 L 117 110 C 103 115, 84 112, 74 102 C 72 90, 73 78, 76 70 Z"
                fill={fillFor('chest')}
                fillOpacity="0.92"
              />
              <path
                d="M 164 70 C 150 66, 133 69, 123 74 L 123 110 C 137 115, 156 112, 166 102 C 168 90, 167 78, 164 70 Z"
                fill={fillFor('chest')}
                fillOpacity="0.92"
              />
            </g>
            <g {...bindZone('biceps')}>
              <path
                d="M 49 106 C 45 117, 44 134, 46 146 C 51 150, 59 147, 63 137 C 66 125, 66 114, 63 106 Z"
                fill={fillFor('biceps')}
                fillOpacity="0.92"
              />
              <path
                d="M 191 106 C 195 117, 196 134, 194 146 C 189 150, 181 147, 177 137 C 174 125, 174 114, 177 106 Z"
                fill={fillFor('biceps')}
                fillOpacity="0.92"
              />
            </g>
            <g {...bindZone('core')}>
              <path
                d="M 82 117 Q 120 112, 158 117 C 163 136, 163 156, 156 172 Q 120 183, 84 172 C 77 156, 77 136, 82 117 Z"
                fill={fillFor('core')}
                fillOpacity="0.9"
              />
            </g>
            <g {...bindZone('quads')}>
              <path
                d="M 76 188 C 88 184, 105 188, 114 198 C 113 220, 111 240, 108 256 C 98 260, 88 258, 82 252 C 77 232, 74 208, 76 188 Z"
                fill={fillFor('quads')}
                fillOpacity="0.92"
              />
              <path
                d="M 164 188 C 152 184, 135 188, 126 198 C 127 220, 129 240, 132 256 C 142 260, 152 258, 158 252 C 163 232, 166 208, 164 188 Z"
                fill={fillFor('quads')}
                fillOpacity="0.92"
              />
            </g>
          </>
        ) : (
          <>
            <g {...bindZone('shoulders')}>
              <path
                d="M 76 66 C 65 69, 60 79, 61 95 C 65 98, 72 95, 77 88 C 80 81, 80 71, 76 66 Z"
                fill={fillFor('shoulders')}
                fillOpacity="0.92"
              />
              <path
                d="M 164 66 C 175 69, 180 79, 179 95 C 175 98, 168 95, 163 88 C 160 81, 160 71, 164 66 Z"
                fill={fillFor('shoulders')}
                fillOpacity="0.92"
              />
            </g>
            <g {...bindZone('chest')}>
              <path
                d="M 82 69 C 93 66, 108 68, 117 72 L 117 104 C 106 108, 90 105, 80 96 C 79 86, 79 75, 82 69 Z"
                fill={fillFor('chest')}
                fillOpacity="0.92"
              />
              <path
                d="M 158 69 C 147 66, 132 68, 123 72 L 123 104 C 134 108, 150 105, 160 96 C 161 86, 161 75, 158 69 Z"
                fill={fillFor('chest')}
                fillOpacity="0.92"
              />
            </g>
            <g {...bindZone('biceps')}>
              <path
                d="M 61 100 C 57 108, 56 124, 57 137 C 61 141, 66 138, 69 130 C 71 120, 72 108, 70 100 Z"
                fill={fillFor('biceps')}
                fillOpacity="0.92"
              />
              <path
                d="M 179 100 C 183 108, 184 124, 183 137 C 179 141, 174 138, 171 130 C 169 120, 168 108, 170 100 Z"
                fill={fillFor('biceps')}
                fillOpacity="0.92"
              />
            </g>
            <g {...bindZone('core')}>
              <path
                d="M 95 111 Q 120 107, 145 111 L 140 165 Q 120 174, 100 165 Z"
                fill={fillFor('core')}
                fillOpacity="0.9"
              />
            </g>
            <g {...bindZone('quads')}>
              <path
                d="M 87 184 C 96 180, 108 184, 114 195 C 113 216, 110 236, 106 250 C 99 254, 92 252, 88 246 C 85 226, 84 202, 87 184 Z"
                fill={fillFor('quads')}
                fillOpacity="0.92"
              />
              <path
                d="M 153 184 C 144 180, 132 184, 126 195 C 127 216, 130 236, 134 250 C 141 254, 148 252, 152 246 C 155 226, 156 202, 153 184 Z"
                fill={fillFor('quads')}
                fillOpacity="0.92"
              />
            </g>
          </>
        )
      ) : isEndo ? (
        <>
          <g {...bindZone('shoulders')}>
            <path
              d="M 69 67 C 55 71, 48 83, 49 101 C 54 105, 64 102, 70 93 C 73 84, 74 73, 69 67 Z"
              fill={fillFor('shoulders')}
              fillOpacity="0.92"
            />
            <path
              d="M 171 67 C 185 71, 192 83, 191 101 C 186 105, 176 102, 170 93 C 167 84, 166 73, 171 67 Z"
              fill={fillFor('shoulders')}
              fillOpacity="0.92"
            />
          </g>
          <g {...bindZone('back')}>
            <path
              d="M 101 56 L 120 53 L 139 56 L 166 70 C 171 92, 170 118, 165 148 C 159 160, 142 167, 120 168 C 98 167, 81 160, 75 148 C 70 118, 69 92, 74 70 Z"
              fill={fillFor('back')}
              fillOpacity="0.92"
            />
          </g>
          <g {...bindZone('triceps')}>
            <path
              d="M 48 105 C 44 117, 43 134, 46 147 C 52 151, 60 147, 64 136 C 67 124, 67 113, 63 105 Z"
              fill={fillFor('triceps')}
              fillOpacity="0.92"
            />
            <path
              d="M 192 105 C 196 117, 197 134, 194 147 C 188 151, 180 147, 176 136 C 173 124, 173 113, 177 105 Z"
              fill={fillFor('triceps')}
              fillOpacity="0.92"
            />
          </g>
          <g {...bindZone('hamstrings')}>
            <path
              d="M 78 198 C 90 195, 105 198, 114 206 C 113 226, 111 244, 108 258 C 98 261, 88 259, 82 254 C 78 236, 76 216, 78 198 Z"
              fill={fillFor('hamstrings')}
              fillOpacity="0.92"
            />
            <path
              d="M 162 198 C 150 195, 135 198, 126 206 C 127 226, 129 244, 132 258 C 142 261, 152 259, 158 254 C 162 236, 164 216, 162 198 Z"
              fill={fillFor('hamstrings')}
              fillOpacity="0.92"
            />
          </g>
          <g {...bindZone('calves')}>
            <path
              d="M 84 268 C 92 265, 102 266, 107 272 C 107 290, 105 306, 101 320 C 95 322, 89 320, 86 312 C 82 298, 81 282, 84 268 Z"
              fill={fillFor('calves')}
              fillOpacity="0.92"
            />
            <path
              d="M 156 268 C 148 265, 138 266, 133 272 C 133 290, 135 306, 139 320 C 145 322, 151 320, 154 312 C 158 298, 159 282, 156 268 Z"
              fill={fillFor('calves')}
              fillOpacity="0.92"
            />
          </g>
        </>
      ) : (
        <>
          <g {...bindZone('shoulders')}>
            <path
              d="M 76 66 C 65 69, 60 79, 61 95 C 65 98, 72 95, 77 88 C 80 81, 80 71, 76 66 Z"
              fill={fillFor('shoulders')}
              fillOpacity="0.92"
            />
            <path
              d="M 164 66 C 175 69, 180 79, 179 95 C 175 98, 168 95, 163 88 C 160 81, 160 71, 164 66 Z"
              fill={fillFor('shoulders')}
              fillOpacity="0.92"
            />
          </g>
          <g {...bindZone('back')}>
            <path
              d="M 105 56 L 120 53 L 135 56 L 158 68 C 162 84, 159 104, 152 126 L 144 152 L 120 160 L 96 152 L 88 126 C 81 104, 78 84, 82 68 Z"
              fill={fillFor('back')}
              fillOpacity="0.92"
            />
          </g>
          <g {...bindZone('triceps')}>
            <path
              d="M 60 99 C 56 109, 55 125, 57 139 C 62 142, 67 138, 70 128 C 72 117, 72 106, 69 99 Z"
              fill={fillFor('triceps')}
              fillOpacity="0.92"
            />
            <path
              d="M 180 99 C 184 109, 185 125, 183 139 C 178 142, 173 138, 170 128 C 168 117, 168 106, 171 99 Z"
              fill={fillFor('triceps')}
              fillOpacity="0.92"
            />
          </g>
          <g {...bindZone('hamstrings')}>
            <path
              d="M 88 194 C 97 192, 108 195, 114 202 C 112 222, 109 240, 106 254 C 99 257, 92 255, 88 250 C 86 232, 86 212, 88 194 Z"
              fill={fillFor('hamstrings')}
              fillOpacity="0.92"
            />
            <path
              d="M 152 194 C 143 192, 132 195, 126 202 C 128 222, 131 240, 134 254 C 141 257, 148 255, 152 250 C 154 232, 154 212, 152 194 Z"
              fill={fillFor('hamstrings')}
              fillOpacity="0.92"
            />
          </g>
          <g {...bindZone('calves')}>
            <path
              d="M 88 265 C 94 263, 102 264, 106 269 C 106 286, 104 303, 101 317 C 96 319, 92 317, 89 309 C 86 296, 86 280, 88 265 Z"
              fill={fillFor('calves')}
              fillOpacity="0.92"
            />
            <path
              d="M 152 265 C 146 263, 138 264, 134 269 C 134 286, 136 303, 139 317 C 144 319, 148 317, 151 309 C 154 296, 154 280, 152 265 Z"
              fill={fillFor('calves')}
              fillOpacity="0.92"
            />
          </g>
        </>
      )}
    </svg>
  );
};

export const BodySilhouette: React.FC<BodySilhouetteProps> = ({
  profile,
  anatomyView,
  onAnatomyViewChange,
  userA,
  userB,
  selectedDate,
  onSelectMuscle,
  onOpenWorkoutModal,
  onToggleGymDay,
  heroLayout = 'wide',
}) => {
  const isCompactHero = heroLayout === 'compact';
  const stageRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<HoveredMuscleState | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);

  const activeUser = profile === 'userB' ? userB : userA;
  const activeStreakPoints = activeUser.streakPoints ?? 0;
  const activeTierVisual = resolveStreakTierVisual(activeUser.streakTierLabel, activeStreakPoints);
  const streakSummaryLine = formatStreakPointsSummary(
    activeUser.streakDays,
    activeStreakPoints,
    activeUser.streakTierLabel
  );
  const flameTargetUser =
    profile === 'compare'
      ? (userB.streakPoints ?? userB.streakDays) >= (userA.streakPoints ?? userA.streakDays)
        ? userB
        : userA
      : activeUser;
  const flameStatsA = getWeeklyFlameStats(userA, selectedDate);
  const flameStatsB = getWeeklyFlameStats(userB, selectedDate);
  const activeFlameStats =
    profile === 'compare'
      ? flameTargetUser.id === userB.id
        ? flameStatsB
        : flameStatsA
      : profile === 'userB'
        ? flameStatsB
        : flameStatsA;
  const compareFlameLabel =
    profile === 'compare'
      ? `${userA.label} ${userA.streakPoints ?? 0} pts vs ${userB.label} ${userB.streakPoints ?? 0} pts`
      : undefined;

  const handleHoverMuscle = (
    userId: UserId,
    muscleId: MuscleId,
    e: React.MouseEvent<SVGGElement> | React.FocusEvent<SVGGElement>
  ) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();

    let rawX = rect.width / 2;
    let rawY = rect.height / 2;

    if ('clientX' in e && e.clientX !== 0) {
      rawX = e.clientX - rect.left + 14;
      rawY = e.clientY - rect.top - 24;
    } else {
      const targetRect = e.currentTarget.getBoundingClientRect();
      rawX = targetRect.left - rect.left + targetRect.width / 2 + 10;
      rawY = targetRect.top - rect.top;
    }

    const x = Math.min(Math.max(12, rawX), Math.max(12, rect.width - 196));
    const y = Math.min(Math.max(12, rawY), Math.max(12, rect.height - 76));

    setHovered({ userId, muscleId, x, y });
  };

  const hoveredData = hovered
    ? (hovered.userId === 'userB' ? userB : userA).muscles[hovered.muscleId]
    : null;

  return (
    <section
      className={
        isCompactHero
          ? 'w-full h-full rounded-[22px] p-5 bg-[var(--surface-1)] border border-[var(--separator)] flex flex-col items-center justify-between gap-4'
          : 'w-full py-4 sm:py-6 flex flex-col lg:flex-row items-center justify-between gap-8 lg:gap-12'
      }
    >
      {/* Left/Main: Borderless Large Hero Silhouette on True Canvas */}
      <div
        ref={stageRef}
        className={
          isCompactHero
            ? 'relative flex-1 w-full flex flex-col items-center justify-center min-h-[240px] [&_svg]:max-h-[290px] [&_svg]:w-auto'
            : 'relative flex-1 w-full flex flex-col items-center justify-center min-h-[380px] sm:min-h-[470px]'
        }
      >
        <div className="w-full flex items-center justify-center">
          {profile === 'compare' ? (
            <div className="grid grid-cols-2 gap-4 sm:gap-10 items-center justify-items-center w-full max-w-[520px]">
              <div className="flex flex-col items-center gap-2">
                <SingleSilhouetteSVG
                  user={userA}
                  view={anatomyView}
                  compact
                  onHoverMuscle={(id, e) => handleHoverMuscle('userA', id, e)}
                  onLeaveMuscle={() => setHovered(null)}
                  onClickMuscle={(id) => onSelectMuscle('userA', id)}
                />
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  {userA.label} · {userA.metrics.bodyType === 'endomorph' ? 'Endomorph' : 'Mesomorph'}
                </span>
              </div>
              <div className="flex flex-col items-center gap-2">
                <SingleSilhouetteSVG
                  user={userB}
                  view={anatomyView}
                  compact
                  onHoverMuscle={(id, e) => handleHoverMuscle('userB', id, e)}
                  onLeaveMuscle={() => setHovered(null)}
                  onClickMuscle={(id) => onSelectMuscle('userB', id)}
                />
                <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                  {userB.label} · {userB.metrics.bodyType === 'endomorph' ? 'Endomorph' : 'Mesomorph'}
                </span>
              </div>
            </div>
          ) : (
            <SingleSilhouetteSVG
              user={activeUser}
              view={anatomyView}
              compact={false}
              onHoverMuscle={(id, e) =>
                handleHoverMuscle(profile === 'userB' ? 'userB' : 'userA', id, e)
              }
              onLeaveMuscle={() => setHovered(null)}
              onClickMuscle={(id) =>
                onSelectMuscle(profile === 'userB' ? 'userB' : 'userA', id)
              }
            />
          )}
        </div>

        {/* Muscle Hover Tooltip */}
        {hovered && hoveredData && (
          <div
            style={{ left: `${hovered.x}px`, top: `${hovered.y}px` }}
            className="pointer-events-none absolute z-30 px-3.5 py-2.5 rounded-[12px] bg-[var(--surface-1)] shadow-[0_8px_28px_rgba(0,0,0,0.28)] flex items-center gap-3"
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: getMuscleTokenFill(hoveredData.hits) }}
            />
            <div className="flex flex-col">
              <div className="flex items-baseline gap-2">
                <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                  {profile === 'compare'
                    ? `${hovered.userId === 'userA' ? userA.label : userB.label} · ${hoveredData.name}`
                    : hoveredData.name}
                </span>
                <span className="font-mono text-[13px] font-medium text-[var(--accent)] tabular-nums">
                  {hoveredData.hits}x
                </span>
              </div>
              <span className="text-[13px] text-[var(--text-secondary)]">
                Last trained {hoveredData.last}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Right: Single Large Display Hero Metric + Clean Controls */}
      <div
        className={
          isCompactHero
            ? 'w-full shrink-0 flex flex-col items-center text-center gap-3'
            : 'w-full lg:w-[320px] shrink-0 flex flex-col items-center lg:items-start text-center lg:text-left gap-6'
        }
      >
        {/* Single Big Hero Display Number (Streak) + Interactive Weekly-Stat Flame */}
        <div
          className={
            isCompactHero
              ? 'flex flex-col items-center gap-1'
              : 'flex flex-col items-center lg:items-start gap-1'
          }
        >
          <div
            className={
              isCompactHero
                ? 'flex items-center justify-center gap-3'
                : 'flex items-center justify-center lg:justify-start gap-3'
            }
          >
            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              className="pressable group flex items-baseline cursor-pointer text-left"
              aria-label="Open streak calendar"
            >
              <span className="font-mono text-[68px] sm:text-[76px] leading-[1] font-normal tracking-[-0.04em] text-[var(--text-primary)] tabular-nums">
                {profile === 'compare'
                  ? `${userA.streakDays}/${userB.streakDays}`
                  : activeUser.streakDays}
              </span>
            </button>
            <InteractiveStreakFlame
              streakDays={flameTargetUser.streakDays}
              streakPoints={flameTargetUser.streakPoints ?? 0}
              tierLabel={flameTargetUser.streakTierLabel}
              stats={activeFlameStats}
              compareLabel={compareFlameLabel}
            />
          </div>

          <button
            type="button"
            onClick={() => setCalendarOpen(true)}
            className="pressable group min-h-[36px] inline-flex items-center gap-2 text-[15px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            aria-label="Open streak calendar"
          >
            <span className="font-mono tabular-nums">
              {profile === 'compare'
                ? `${userA.streakDays}d (${userA.streakPoints ?? 0} pts) / ${userB.streakDays}d (${userB.streakPoints ?? 0} pts)`
                : streakSummaryLine}
            </span>
            <Calendar className="w-4 h-4 text-[var(--accent)]" />
          </button>

          <p className="text-[15px] text-[var(--text-secondary)] mt-1">
            {profile === 'compare' ? (
              <span className="font-mono tabular-nums">
                {userA.volumeTons.toFixed(1)}t vs {userB.volumeTons.toFixed(1)}t weekly volume
              </span>
            ) : (
              <>
                <span className="font-mono tabular-nums text-[var(--text-primary)] font-medium">
                  {activeUser.volumeTons.toFixed(1)}t
                </span>{' '}
                weekly volume ·{' '}
                {activeUser.metrics.bodyType === 'endomorph' ? 'Endomorph' : 'Mesomorph'} ·{' '}
                <span className="font-mono tabular-nums">{activeUser.metrics.weightKg} kg</span>
              </>
            )}
          </p>
        </div>

        {/* Unified SegmentedControl: Front / Back */}
        <div className="w-full max-w-[260px]">
          <SegmentedControl<AnatomyView>
            ariaLabel="Body orientation"
            fullWidth
            value={anatomyView}
            onChange={(val) => {
              setHovered(null);
              onAnatomyViewChange(val);
            }}
            options={[
              { value: 'front', label: 'Front' },
              { value: 'back', label: 'Back' },
            ]}
          />
        </div>

        {/* Quiet Stimulus Legend */}
        <div className="flex items-center gap-4 text-[13px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--muscle-cold)]" /> 0x Rested
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--muscle-warm)]" /> 1x Active
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--muscle-peak)]" /> 2x+ Peak
          </span>
        </div>

        {/* Primary Action: Dumbbell Icon + Log Workout Label */}
        <button
          type="button"
          onClick={onOpenWorkoutModal}
          aria-label="Log Workout"
          title="Log Workout"
          className="pressable relative overflow-hidden min-h-[52px] px-5 rounded-[14px] bg-[linear-gradient(135deg,rgba(255,94,58,0.86),rgba(255,45,85,0.82))] dark:bg-[linear-gradient(135deg,rgba(255,94,58,0.80),rgba(255,45,85,0.76))] backdrop-blur-xl backdrop-saturate-150 border border-white/40 dark:border-white/25 hover:brightness-105 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.5),inset_0_-1px_0_rgba(0,0,0,0.12),0_4px_14px_rgba(255,45,85,0.20)] inline-flex items-center justify-center gap-2.5 cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-[linear-gradient(180deg,rgba(255,255,255,0.24),rgba(255,255,255,0))]"
          />
          <Dumbbell className="relative z-10 w-5 h-5 shrink-0" strokeWidth={2.1} aria-hidden="true" />
          <span className="relative z-10 text-[16px] font-semibold tracking-[-0.01em] whitespace-nowrap">
            Log Workout
          </span>
        </button>
      </div>

      {/* Streak Calendar Bottom Sheet */}
      <BottomSheet
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        title={
          profile === 'compare'
            ? `Streaks · ${userA.label} ${userA.streakDays}d / ${userB.label} ${userB.streakDays}d`
            : `${activeUser.streakDays} Day Streak`
        }
        subtitle={
          profile === 'compare'
            ? 'Gym attendance comparison'
            : `${activeTierVisual.label} · ${streakSummaryLine}`
        }
      >
        <StreakCalendar
          profile={profile}
          gymDaysA={userA.gymDays}
          gymDaysB={userB.gymDays}
          labelA={userA.label}
          labelB={userB.label}
          onToggleGymDay={onToggleGymDay}
        />
      </BottomSheet>
    </section>
  );
};
