export type UserId = string;
export type ProfileMode = UserId | 'compare';
export type AnatomyView = 'front' | 'back';
export type ExerciseKey = string;
export type Granularity = 'session' | 'week';
export type BodyType = 'ectomorph' | 'mesomorph' | 'endomorph';
export type TrainingGoal = 'Hypertrophy' | 'Strength' | 'Recomposition' | 'Cut' | 'Bulk';
export type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
export type AppTab = 'today' | 'body' | 'nutrition' | 'profile';
export type ThemePreference = 'system' | 'light' | 'dark';

export type MuscleId =
  | 'chest'
  | 'shoulders'
  | 'triceps'
  | 'biceps'
  | 'back'
  | 'core'
  | 'quads'
  | 'hamstrings'
  | 'calves';

export interface ExerciseCatalogItem {
  key: ExerciseKey;
  label: string;
  shortLabel: string;
  muscle: MuscleId;
  isBodyweight?: boolean;
  isCustom?: boolean;
}

export interface UserMetrics {
  weightKg: number;
  heightCm: number;
  age: number;
  bodyFatPct: number;
  bodyType: BodyType;
  goal: TrainingGoal;
  routineName: string;
  daysPerWeek: number;
  weeklySchedule: Record<DayOfWeek, string>;
  notes: string;
}

export interface MuscleStatus {
  name: string;
  hits: number;
  last: string;
}

export interface ProgressionPoint {
  l: string;
  w: number;
  r: number;
}

export interface ExerciseProgression {
  session: ProgressionPoint[];
  week: ProgressionPoint[];
}

export interface MealEntry {
  id: string;
  name: string;
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
  loggedAt: string;
}

export interface WorkoutEntry {
  id: string;
  exercise: ExerciseKey;
  exerciseName: string;
  muscle: MuscleId;
  weight: number;
  reps: number;
  sets: number;
  loggedAt: string;
}

export type StreakTierLabel = 'spark' | 'ember' | 'blaze' | 'inferno';

export interface UserTelemetry {
  id: UserId;
  label: string;
  streakDays: number;
  streakPoints?: number;
  streakShadeTier?: number;
  streakTierLabel?: StreakTierLabel;
  nextTierLabel?: string | null;
  nextTierPoints?: number | null;
  pointsToNextTier?: number;
  gymDays: string[];
  volumeTons: number;
  uniqueMuscleHits?: number;
  proteinHit: number;
  proteinTarget: number;
  calorieHit: number;
  calorieTarget: number;
  carbsHit: number;
  carbsTarget: number;
  fatHit: number;
  fatTarget: number;
  metrics: UserMetrics;
  muscles: Record<MuscleId, MuscleStatus>;
  exerciseLabels: Record<ExerciseKey, string>;
  progression: Record<ExerciseKey, ExerciseProgression>;
  meals: MealEntry[];
  workouts: WorkoutEntry[];
}
