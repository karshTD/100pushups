import type {
  BodyType,
  DayOfWeek,
  ExerciseCatalogItem,
  ExerciseKey,
  MuscleId,
  TrainingGoal,
  UserId,
  UserTelemetry,
} from '../types';

export function getBodyTypeLabel(bodyType: BodyType): string {
  if (bodyType === 'ectomorph') return 'Ectomorph';
  if (bodyType === 'endomorph') return 'Endomorph';
  return 'Mesomorph';
}

export const DAYS_OF_WEEK: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const TRAINING_GOALS: TrainingGoal[] = [
  'Hypertrophy',
  'Strength',
  'Recomposition',
  'Cut',
  'Bulk',
];

export const ROUTINE_PRESETS: { name: string; daysPerWeek: number; schedule: Record<DayOfWeek, string> }[] = [
  {
    name: 'Push / Pull / Legs',
    daysPerWeek: 6,
    schedule: {
      Mon: 'Push',
      Tue: 'Pull',
      Wed: 'Legs',
      Thu: 'Push',
      Fri: 'Pull',
      Sat: 'Legs',
      Sun: 'Rest',
    },
  },
  {
    name: 'Upper / Lower',
    daysPerWeek: 4,
    schedule: {
      Mon: 'Upper A',
      Tue: 'Lower A',
      Wed: 'Rest',
      Thu: 'Upper B',
      Fri: 'Lower B',
      Sat: 'Conditioning',
      Sun: 'Rest',
    },
  },
  {
    name: 'Full Body 3x',
    daysPerWeek: 3,
    schedule: {
      Mon: 'Full Body A',
      Tue: 'Rest',
      Wed: 'Full Body B',
      Thu: 'Rest',
      Fri: 'Full Body C',
      Sat: 'Active Recovery',
      Sun: 'Rest',
    },
  },
  {
    name: 'PPL + UL',
    daysPerWeek: 5,
    schedule: {
      Mon: 'Push',
      Tue: 'Pull',
      Wed: 'Legs',
      Thu: 'Rest',
      Fri: 'Upper',
      Sat: 'Lower',
      Sun: 'Rest',
    },
  },
  {
    name: 'UL Alternate',
    daysPerWeek: 5,
    schedule: {
      Mon: 'Upper A',
      Tue: 'Lower A',
      Wed: 'Rest',
      Thu: 'Upper B',
      Fri: 'Lower B',
      Sat: 'Upper A (Alt)',
      Sun: 'Rest',
    },
  },
  {
    name: 'Powerbuilding 5-Day',
    daysPerWeek: 5,
    schedule: {
      Mon: 'Upper Power',
      Tue: 'Lower Power',
      Wed: 'Rest',
      Thu: 'Push Hypertrophy',
      Fri: 'Pull Hypertrophy',
      Sat: 'Legs Hypertrophy',
      Sun: 'Rest',
    },
  },
];

export const EXERCISE_CATALOG: ExerciseCatalogItem[] = [
  // Chest
  { key: 'bench_press', label: 'Bench Press', shortLabel: 'Bench', muscle: 'chest' },
  { key: 'db_chest_press', label: 'DB Chest Press', shortLabel: 'DB Chest', muscle: 'chest' },
  { key: 'peck_decks', label: 'Peck Decks', shortLabel: 'Peck Decks', muscle: 'chest' },
  { key: 'incline_db_press', label: 'Incline Dumbbell Press', shortLabel: 'Incline DB', muscle: 'chest' },
  { key: 'chest_fly', label: 'Cable Chest Fly', shortLabel: 'Chest Fly', muscle: 'chest' },
  { key: 'weighted_dips', label: 'Weighted Dips', shortLabel: 'Dips', muscle: 'chest' },
  { key: 'pushups', label: 'Pushups', shortLabel: 'Pushups', muscle: 'chest', isBodyweight: true },

  // Shoulders
  { key: 'db_shoulder_press', label: 'DB Shoulder Press', shortLabel: 'DB Press', muscle: 'shoulders' },
  { key: 'overhead_press', label: 'Overhead Press', shortLabel: 'OHP', muscle: 'shoulders' },
  { key: 'lateral_raises', label: 'Lateral Raises', shortLabel: 'Lat Raise', muscle: 'shoulders' },
  { key: 'arnold_press', label: 'Arnold Press', shortLabel: 'Arnold', muscle: 'shoulders' },
  { key: 'face_pulls', label: 'Face Pulls', shortLabel: 'Face Pull', muscle: 'shoulders' },

  // Triceps
  { key: 'tricep_pushdown', label: 'Tricep Pushdowns', shortLabel: 'Pushdown', muscle: 'triceps' },
  { key: 'skullcrushers', label: 'Skullcrushers', shortLabel: 'Skullcrusher', muscle: 'triceps' },
  { key: 'overhead_tricep_ext', label: 'Overhead Tricep Ext.', shortLabel: 'OH Tricep', muscle: 'triceps' },

  // Biceps
  { key: 'db_curl', label: 'Bicep Curl', shortLabel: 'DB Curl', muscle: 'biceps' },
  { key: 'hammer_curl', label: 'Hammer Curl', shortLabel: 'Hammer', muscle: 'biceps' },
  { key: 'preacher_curl', label: 'Preacher Curl', shortLabel: 'Preacher', muscle: 'biceps' },

  // Back
  { key: 'pull_ups', label: 'Pull-Ups', shortLabel: 'Pull-Ups', muscle: 'back', isBodyweight: true },
  { key: 'barbell_row', label: 'Barbell Row', shortLabel: 'BB Row', muscle: 'back' },
  { key: 'lat_pulldown', label: 'Lat Pulldown', shortLabel: 'Pulldown', muscle: 'back' },
  { key: 'seated_cable_row', label: 'Seated Cable Row', shortLabel: 'Cable Row', muscle: 'back' },
  { key: 'deadlift', label: 'Deadlift', shortLabel: 'Deadlift', muscle: 'back' },

  // Core
  { key: 'hanging_leg_raise', label: 'Hanging Leg Raise', shortLabel: 'Leg Raise', muscle: 'core', isBodyweight: true },
  { key: 'cable_crunch', label: 'Cable Crunch', shortLabel: 'Crunch', muscle: 'core' },
  { key: 'ab_wheel', label: 'Ab Wheel Rollout', shortLabel: 'Ab Wheel', muscle: 'core', isBodyweight: true },

  // Quads
  { key: 'smith_squat', label: 'Smith Squat', shortLabel: 'Smith Squat', muscle: 'quads' },
  { key: 'squat', label: 'Barbell Squat', shortLabel: 'Squat', muscle: 'quads' },
  { key: 'weighted_squats', label: 'Weighted Squats', shortLabel: 'Weighted Squats', muscle: 'quads' },
  { key: 'bw_squats', label: 'BW Squats', shortLabel: 'BW Squats', muscle: 'quads', isBodyweight: true },
  { key: 'leg_press', label: 'Leg Press', shortLabel: 'Leg Press', muscle: 'quads' },
  { key: 'bulgarian_split_squat', label: 'Bulgarian Split Squat', shortLabel: 'Split Squat', muscle: 'quads' },
  { key: 'leg_extension', label: 'Leg Extension', shortLabel: 'Leg Ext', muscle: 'quads' },

  // Hamstrings
  { key: 'romanian_deadlift', label: 'Romanian Deadlift', shortLabel: 'RDL', muscle: 'hamstrings' },
  { key: 'leg_curl', label: 'Seated Leg Curl', shortLabel: 'Leg Curl', muscle: 'hamstrings' },
  { key: 'hip_thrust', label: 'Hip Thrust', shortLabel: 'Hip Thrust', muscle: 'hamstrings' },
];

export const MUSCLE_DEFAULT_EXERCISE: Record<MuscleId, ExerciseKey> = {
  chest: 'bench_press',
  shoulders: 'db_shoulder_press',
  triceps: 'tricep_pushdown',
  biceps: 'db_curl',
  back: 'barbell_row',
  core: 'cable_crunch',
  quads: 'smith_squat',
  hamstrings: 'romanian_deadlift',
};

export function normalizeExerciseKey(
  name: string,
  extraCatalog: ExerciseCatalogItem[] = []
): ExerciseKey {
  const trimmed = name.trim().toLowerCase();
  const combined = [...extraCatalog, ...EXERCISE_CATALOG];
  const catalogMatch = combined.find(
    (c) =>
      c.key === trimmed ||
      c.label.toLowerCase() === trimmed ||
      c.shortLabel.toLowerCase() === trimmed
  );
  if (catalogMatch) return catalogMatch.key;
  const slug = trimmed
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'custom-exercise';
}

export function getExerciseShortLabel(
  key: ExerciseKey,
  customLabels?: Record<ExerciseKey, string>,
  extraCatalog: ExerciseCatalogItem[] = []
): string {
  const combined = [...extraCatalog, ...EXERCISE_CATALOG];
  const catalog = combined.find((c) => c.key === key);
  if (catalog) return catalog.shortLabel;
  if (customLabels?.[key]) return customLabels[key];
  return key
    .split('-')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

export function getExerciseFullLabel(
  key: ExerciseKey,
  customLabels?: Record<ExerciseKey, string>,
  extraCatalog: ExerciseCatalogItem[] = []
): string {
  const combined = [...extraCatalog, ...EXERCISE_CATALOG];
  const catalog = combined.find((c) => c.key === key);
  if (catalog) return catalog.label;
  if (customLabels?.[key]) return customLabels[key];
  return getExerciseShortLabel(key, customLabels, extraCatalog);
}

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function generateStreakDates(streakDays: number, anchorDate = new Date()): string[] {
  const dates: string[] = [];
  for (let i = 0; i < streakDays; i++) {
    const d = new Date(
      anchorDate.getFullYear(),
      anchorDate.getMonth(),
      anchorDate.getDate() - i
    );
    dates.push(toDateKey(d));
  }
  return dates;
}

export function computeCurrentStreak(gymDays: string[], anchorDate = new Date()): number {
  const set = new Set(gymDays);
  let streak = 0;
  const cursor = new Date(
    anchorDate.getFullYear(),
    anchorDate.getMonth(),
    anchorDate.getDate()
  );
  if (!set.has(toDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (set.has(toDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

const DEFAULT_EXERCISE_LABELS: Record<ExerciseKey, string> = {
  bench: 'Bench',
  squat: 'Squat',
  curl: 'Curl',
};

export const INITIAL_USERS: Record<UserId, UserTelemetry> = {
  userA: {
    id: 'userA',
    label: 'User A',
    streakDays: 24,
    gymDays: generateStreakDates(24),
    volumeTons: 14.3,
    proteinHit: 168,
    proteinTarget: 175,
    calorieHit: 2140,
    calorieTarget: 2250,
    carbsHit: 218,
    carbsTarget: 240,
    fatHit: 62,
    fatTarget: 68,
    metrics: {
      weightKg: 76.5,
      heightCm: 179,
      age: 26,
      bodyFatPct: 14.2,
      bodyType: 'mesomorph',
      goal: 'Hypertrophy',
      routineName: 'Push / Pull / Legs',
      daysPerWeek: 5,
      weeklySchedule: {
        Mon: 'Push',
        Tue: 'Pull',
        Wed: 'Legs',
        Thu: 'Rest',
        Fri: 'Upper',
        Sat: 'Lower',
        Sun: 'Rest',
      },
      notes: 'Focus on progressive overload on Bench Press and adding direct tricep volume.',
    },
    muscles: {
      chest: { name: 'Chest', hits: 1, last: '2d ago' },
      shoulders: { name: 'Shoulders', hits: 3, last: 'Yesterday' },
      triceps: { name: 'Triceps', hits: 0, last: '6d ago' },
      biceps: { name: 'Biceps', hits: 1, last: '3d ago' },
      back: { name: 'Back', hits: 2, last: 'Yesterday' },
      core: { name: 'Core', hits: 1, last: '2d ago' },
      quads: { name: 'Quads', hits: 2, last: '3d ago' },
      hamstrings: { name: 'Hamstrings', hits: 1, last: '3d ago' },
    },
    exerciseLabels: { ...DEFAULT_EXERCISE_LABELS },
    progression: {
      bench: {
        session: [
          { l: 'S1', w: 65, r: 8 },
          { l: 'S2', w: 67.5, r: 8 },
          { l: 'S3', w: 70, r: 7 },
          { l: 'S4', w: 72.5, r: 8 },
          { l: 'S5', w: 75, r: 7 },
          { l: 'S6', w: 77.5, r: 8 },
        ],
        week: [
          { l: 'W1', w: 62.5, r: 8 },
          { l: 'W2', w: 66.5, r: 8 },
          { l: 'W3', w: 70, r: 8 },
          { l: 'W4', w: 74, r: 8 },
          { l: 'W5', w: 77.5, r: 8 },
        ],
      },
      squat: {
        session: [
          { l: 'S1', w: 85, r: 8 },
          { l: 'S2', w: 87.5, r: 8 },
          { l: 'S3', w: 90, r: 8 },
          { l: 'S4', w: 92.5, r: 7 },
          { l: 'S5', w: 95, r: 8 },
          { l: 'S6', w: 97.5, r: 8 },
        ],
        week: [
          { l: 'W1', w: 82.5, r: 8 },
          { l: 'W2', w: 86, r: 8 },
          { l: 'W3', w: 90, r: 8 },
          { l: 'W4', w: 94, r: 8 },
          { l: 'W5', w: 97.5, r: 8 },
        ],
      },
      curl: {
        session: [
          { l: 'S1', w: 14, r: 10 },
          { l: 'S2', w: 14, r: 12 },
          { l: 'S3', w: 16, r: 10 },
          { l: 'S4', w: 16, r: 11 },
          { l: 'S5', w: 18, r: 9 },
          { l: 'S6', w: 18, r: 10 },
        ],
        week: [
          { l: 'W1', w: 12, r: 12 },
          { l: 'W2', w: 14, r: 11 },
          { l: 'W3', w: 16, r: 10 },
          { l: 'W4', w: 17, r: 10 },
          { l: 'W5', w: 18, r: 10 },
        ],
      },
    },
    meals: [],
    workouts: [],
  },
  userB: {
    id: 'userB',
    label: 'User B',
    streakDays: 45,
    gymDays: generateStreakDates(45),
    volumeTons: 16.9,
    proteinHit: 182,
    proteinTarget: 200,
    calorieHit: 2380,
    calorieTarget: 2400,
    carbsHit: 246,
    carbsTarget: 260,
    fatHit: 71,
    fatTarget: 75,
    metrics: {
      weightKg: 91.0,
      heightCm: 181,
      age: 29,
      bodyFatPct: 20.5,
      bodyType: 'endomorph',
      goal: 'Strength',
      routineName: 'Powerbuilding 5-Day',
      daysPerWeek: 5,
      weeklySchedule: {
        Mon: 'Upper Power',
        Tue: 'Lower Power',
        Wed: 'Rest',
        Thu: 'Push Hypertrophy',
        Fri: 'Pull Hypertrophy',
        Sat: 'Legs Hypertrophy',
        Sun: 'Rest',
      },
      notes: 'Prioritize posterior chain (RDLs / leg curls) while maintaining 2,400 kcal lean target.',
    },
    muscles: {
      chest: { name: 'Chest', hits: 2, last: 'Yesterday' },
      shoulders: { name: 'Shoulders', hits: 2, last: '2d ago' },
      triceps: { name: 'Triceps', hits: 1, last: 'Yesterday' },
      biceps: { name: 'Biceps', hits: 2, last: '2d ago' },
      back: { name: 'Back', hits: 3, last: 'Today' },
      core: { name: 'Core', hits: 1, last: '3d ago' },
      quads: { name: 'Quads', hits: 1, last: '4d ago' },
      hamstrings: { name: 'Hamstrings', hits: 0, last: '8d ago' },
    },
    exerciseLabels: { ...DEFAULT_EXERCISE_LABELS },
    progression: {
      bench: {
        session: [
          { l: 'S1', w: 82.5, r: 6 },
          { l: 'S2', w: 85, r: 6 },
          { l: 'S3', w: 87.5, r: 6 },
          { l: 'S4', w: 87.5, r: 7 },
          { l: 'S5', w: 90, r: 6 },
          { l: 'S6', w: 92.5, r: 6 },
        ],
        week: [
          { l: 'W1', w: 80, r: 6 },
          { l: 'W2', w: 83.5, r: 6 },
          { l: 'W3', w: 87.5, r: 6 },
          { l: 'W4', w: 89, r: 7 },
          { l: 'W5', w: 92.5, r: 6 },
        ],
      },
      squat: {
        session: [
          { l: 'S1', w: 110, r: 6 },
          { l: 'S2', w: 112.5, r: 6 },
          { l: 'S3', w: 115, r: 6 },
          { l: 'S4', w: 117.5, r: 6 },
          { l: 'S5', w: 120, r: 5 },
          { l: 'S6', w: 120, r: 6 },
        ],
        week: [
          { l: 'W1', w: 105, r: 6 },
          { l: 'W2', w: 111, r: 6 },
          { l: 'W3', w: 115, r: 6 },
          { l: 'W4', w: 118.5, r: 6 },
          { l: 'W5', w: 120, r: 6 },
        ],
      },
      curl: {
        session: [
          { l: 'S1', w: 18, r: 10 },
          { l: 'S2', w: 18, r: 11 },
          { l: 'S3', w: 20, r: 9 },
          { l: 'S4', w: 20, r: 10 },
          { l: 'S5', w: 22, r: 8 },
          { l: 'S6', w: 22, r: 9 },
        ],
        week: [
          { l: 'W1', w: 16, r: 10 },
          { l: 'W2', w: 18, r: 10 },
          { l: 'W3', w: 20, r: 9 },
          { l: 'W4', w: 21, r: 9 },
          { l: 'W5', w: 22, r: 9 },
        ],
      },
    },
    meals: [],
    workouts: [],
  },
};

export function createNewUser(
  id: UserId,
  label: string,
  bodyType: BodyType = 'ectomorph'
): UserTelemetry {
  const defaultWeight = bodyType === 'ectomorph' ? 66.0 : bodyType === 'endomorph' ? 88.0 : 76.0;
  const defaultBodyFat = bodyType === 'ectomorph' ? 11.5 : bodyType === 'endomorph' ? 19.5 : 14.0;

  return {
    id,
    label,
    streakDays: 1,
    gymDays: generateStreakDates(1),
    volumeTons: 0,
    proteinHit: 0,
    proteinTarget: 155,
    calorieHit: 0,
    calorieTarget: 2300,
    carbsHit: 0,
    carbsTarget: 260,
    fatHit: 0,
    fatTarget: 65,
    metrics: {
      weightKg: defaultWeight,
      heightCm: 178,
      age: 25,
      bodyFatPct: defaultBodyFat,
      bodyType,
      goal: 'Hypertrophy',
      routineName: 'PPL + UL',
      daysPerWeek: 5,
      weeklySchedule: {
        Mon: 'Push',
        Tue: 'Pull',
        Wed: 'Legs',
        Thu: 'Rest',
        Fri: 'Upper',
        Sat: 'Lower',
        Sun: 'Rest',
      },
      notes: '',
    },
    muscles: {
      chest: { name: 'Chest', hits: 0, last: 'Not yet' },
      shoulders: { name: 'Shoulders', hits: 0, last: 'Not yet' },
      triceps: { name: 'Triceps', hits: 0, last: 'Not yet' },
      biceps: { name: 'Biceps', hits: 0, last: 'Not yet' },
      back: { name: 'Back', hits: 0, last: 'Not yet' },
      core: { name: 'Core', hits: 0, last: 'Not yet' },
      quads: { name: 'Quads', hits: 0, last: 'Not yet' },
      hamstrings: { name: 'Hamstrings', hits: 0, last: 'Not yet' },
    },
    exerciseLabels: { ...DEFAULT_EXERCISE_LABELS },
    progression: {
      bench: {
        session: [{ l: 'S1', w: 50, r: 8 }],
        week: [{ l: 'W1', w: 50, r: 8 }],
      },
      squat: {
        session: [{ l: 'S1', w: 70, r: 8 }],
        week: [{ l: 'W1', w: 70, r: 8 }],
      },
      curl: {
        session: [{ l: 'S1', w: 12, r: 10 }],
        week: [{ l: 'W1', w: 12, r: 10 }],
      },
    },
    meals: [],
    workouts: [],
  };
}

export function getMuscleColor(hits: number): string {
  if (hits <= 0) return '#3B82F6';
  if (hits === 1) return '#EF4444';
  return '#B91C1C';
}

export function getStreakMeta(days: number): {
  tier: string;
  tierNumber: number;
  pipsFilled: number;
  nextMilestone: number;
} {
  const tierNumber = Math.floor(days / 21) + 1;
  const pipsFilled = Math.min(4, tierNumber);
  const nextMilestone = tierNumber * 21;
  return {
    tier: `Tier ${tierNumber}`,
    tierNumber,
    pipsFilled,
    nextMilestone,
  };
}

export interface StreakTierVisual {
  index: number;
  id: 'spark' | 'ember' | 'blaze' | 'inferno';
  label: string;
  minPoints: number;
  outer: string;
  mid: string;
  core: string;
  spark: string;
  glow: string;
}

export const STREAK_FLAME_TIERS: StreakTierVisual[] = [
  {
    index: 0,
    id: 'spark',
    label: 'Spark',
    minPoints: 0,
    outer: '#EAB308',
    mid: '#FACC15',
    core: '#FEF9C3',
    spark: '#FDE047',
    glow: 'rgba(234, 179, 8, 0.44)',
  },
  {
    index: 1,
    id: 'ember',
    label: 'Ember',
    minPoints: 20,
    outer: '#EA580C',
    mid: '#FB923C',
    core: '#FFEDD5',
    spark: '#FDBA74',
    glow: 'rgba(249, 115, 22, 0.48)',
  },
  {
    index: 2,
    id: 'blaze',
    label: 'Blaze',
    minPoints: 60,
    outer: '#DC2626',
    mid: '#EF4444',
    core: '#FECACA',
    spark: '#F87171',
    glow: 'rgba(239, 68, 68, 0.52)',
  },
  {
    index: 3,
    id: 'inferno',
    label: 'Inferno',
    minPoints: 120,
    outer: '#6D28D9',
    mid: '#A855F7',
    core: '#F3E8FF',
    spark: '#D8B4FE',
    glow: 'rgba(147, 51, 234, 0.6)',
  },
];

export function resolveStreakTierVisual(tierLabel?: string, streakPoints = 0): StreakTierVisual {
  const normalized = (tierLabel ?? '').toLowerCase();
  const byLabel = STREAK_FLAME_TIERS.find((t) => t.id === normalized);
  if (byLabel) return byLabel;
  let matched = STREAK_FLAME_TIERS[0];
  for (const tier of STREAK_FLAME_TIERS) {
    if (streakPoints >= tier.minPoints) {
      matched = tier;
    }
  }
  return matched;
}

export interface FlameTier {
  index: number;
  id: 'yellow' | 'orange' | 'bright-red' | 'crimson' | 'blue' | 'violet';
  label: string;
  minScore: number;
  outer: string;
  mid: string;
  core: string;
  spark: string;
  glow: string;
  intensity: number;
}

export const FLAME_TIERS: FlameTier[] = [
  {
    index: 0,
    id: 'yellow',
    label: 'Yellow',
    minScore: 0,
    outer: '#EAB308',
    mid: '#FACC15',
    core: '#FEF9C3',
    spark: '#FDE047',
    glow: 'rgba(234, 179, 8, 0.44)',
    intensity: 1,
  },
  {
    index: 1,
    id: 'orange',
    label: 'Orange',
    minScore: 12,
    outer: '#EA580C',
    mid: '#FB923C',
    core: '#FFEDD5',
    spark: '#FDBA74',
    glow: 'rgba(249, 115, 22, 0.48)',
    intensity: 1.06,
  },
  {
    index: 2,
    id: 'bright-red',
    label: 'Bright Red',
    minScore: 20,
    outer: '#EF4444',
    mid: '#FF6B57',
    core: '#FFE4DF',
    spark: '#FCA5A5',
    glow: 'rgba(239, 68, 68, 0.52)',
    intensity: 1.12,
  },
  {
    index: 3,
    id: 'crimson',
    label: 'Crimson Red',
    minScore: 28,
    outer: '#991B1B',
    mid: '#DC2626',
    core: '#FECACA',
    spark: '#F87171',
    glow: 'rgba(185, 28, 28, 0.56)',
    intensity: 1.18,
  },
  {
    index: 4,
    id: 'blue',
    label: 'Blue',
    minScore: 35,
    outer: '#1D4ED8',
    mid: '#38BDF8',
    core: '#E0F2FE',
    spark: '#7DD3FC',
    glow: 'rgba(37, 99, 235, 0.56)',
    intensity: 1.24,
  },
  {
    index: 5,
    id: 'violet',
    label: 'Violet',
    minScore: 42,
    outer: '#6D28D9',
    mid: '#A855F7',
    core: '#F3E8FF',
    spark: '#D8B4FE',
    glow: 'rgba(147, 51, 234, 0.6)',
    intensity: 1.3,
  },
];

export interface WeeklyFlameStats {
  score: number;
  volumeTons: number;
  muscleHits: number;
  weeklySessions: number;
  tier: FlameTier;
  nextTier: FlameTier | null;
  progressToNextPct: number;
}

export function getWeeklyFlameStats(user: UserTelemetry, anchorDate = new Date()): WeeklyFlameStats {
  const gymSet = new Set(user.gymDays);
  let weeklySessions = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(
      anchorDate.getFullYear(),
      anchorDate.getMonth(),
      anchorDate.getDate() - i
    );
    if (gymSet.has(toDateKey(d))) {
      weeklySessions += 1;
    }
  }

  const muscleHits = Object.values(user.muscles).reduce((sum, m) => sum + m.hits, 0);
  const score = Number((user.volumeTons + muscleHits * 0.6 + weeklySessions * 0.8).toFixed(1));

  let tier = FLAME_TIERS[0];
  for (const candidate of FLAME_TIERS) {
    if (score >= candidate.minScore) {
      tier = candidate;
    }
  }

  const nextTier = FLAME_TIERS[tier.index + 1] ?? null;
  const progressToNextPct = nextTier
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(((score - tier.minScore) / (nextTier.minScore - tier.minScore)) * 100)
        )
      )
    : 100;

  return {
    score,
    volumeTons: user.volumeTons,
    muscleHits,
    weeklySessions,
    tier,
    nextTier,
    progressToNextPct,
  };
}

export function getLaggingMuscles(user: UserTelemetry): string {
  const cold = Object.values(user.muscles).filter((m) => m.hits === 0);
  if (cold.length === 0) return 'None';
  return cold.map((m) => m.name).join(', ');
}

export function getCoachBullets(
  user: UserTelemetry,
  otherUser: UserTelemetry,
  isCompare: boolean
): string[] {
  const lagging = Object.values(user.muscles).filter((m) => m.hits === 0);
  const peak = Object.values(user.muscles).sort((a, b) => b.hits - a.hits)[0];
  const benchPts = user.progression.bench_press?.session ?? user.progression.bench?.session ?? [];
  const benchDelta =
    benchPts.length >= 2
      ? Number((benchPts[benchPts.length - 1].w - benchPts[0].w).toFixed(1))
      : 0;
  const latestBench = benchPts[benchPts.length - 1];
  const proteinRem = Math.max(0, user.proteinTarget - user.proteinHit);
  const streakMeta = getStreakMeta(user.streakDays);

  if (isCompare) {
    const volLeader = user.volumeTons >= otherUser.volumeTons ? user.label : otherUser.label;
    const volDiff = Math.abs(user.volumeTons - otherUser.volumeTons).toFixed(1);
    const streakLeader = user.streakDays >= otherUser.streakDays ? user.label : otherUser.label;
    return [
      `${volLeader} leads total weekly volume by +${volDiff}t (${Math.max(user.volumeTons, otherUser.volumeTons).toFixed(1)}t).`,
      `${streakLeader} holds the longest active streak at ${Math.max(user.streakDays, otherUser.streakDays)} days (${getStreakMeta(Math.max(user.streakDays, otherUser.streakDays)).tier}).`,
      `Lagging (0x) focus: ${user.label} → ${getLaggingMuscles(user)} · ${otherUser.label} → ${getLaggingMuscles(otherUser)}.`,
    ];
  }

  const bullets: string[] = [];

  if (lagging.length > 0) {
    const firstCold = lagging[0];
    const hint =
      firstCold.name === 'Triceps'
        ? 'add 4 sets of pushdowns to balance pressing.'
        : firstCold.name === 'Hamstrings'
          ? 'schedule RDLs or leg curls.'
          : `schedule targeted ${firstCold.name.toLowerCase()} work to clear 0x status.`;
    bullets.push(`${firstCold.name} at 0x stimulus (${firstCold.last})—${hint}`);
  } else {
    bullets.push(`All tracked muscle groups stimulated this cycle; ${peak.name} leads at ${peak.hits}x.`);
  }

  if (user.id === 'userA' && latestBench) {
    bullets.push(
      `Bench Press up +${benchDelta} kg across ${benchPts.length} sessions; ready for ${(latestBench.w + 2.5).toFixed(1).replace(/\.0$/, '')} kg.`
    );
  } else {
    bullets.push(
      `${user.streakDays}-day streak unlocked ${streakMeta.tier} flame; ${peak.name.toLowerCase()} volume leads (${peak.hits}x).`
    );
  }

  if (proteinRem > 0) {
    if (user.id === 'userB') {
      bullets.push(
        `Calories dialed (${user.calorieHit.toLocaleString()} / ${user.calorieTarget.toLocaleString()} kcal); add ${proteinRem}g lean protein.`
      );
    } else {
      bullets.push(
        `Protein is ${proteinRem}g shy of target (${user.proteinHit}g / ${user.proteinTarget}g).`
      );
    }
  } else {
    bullets.push(
      `Daily protein target hit (${user.proteinHit}g / ${user.proteinTarget}g) with ${user.calorieHit.toLocaleString()} kcal logged.`
    );
  }

  return bullets;
}
