import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { AiCoachDrawer } from './components/AiCoachDrawer';
import { BodySilhouette } from './components/BodySilhouette';
import { TodayWorkoutCard } from './components/TodayWorkoutCard';
import { LogMealModal } from './components/LogMealModal';
import { LoginScreen } from './components/LoginScreen';
import { LogWorkoutModal } from './components/LogWorkoutModal';
import { MacroRings } from './components/MacroRings';
import { ProfileMetricsPage } from './components/ProfileMetricsPage';
import { ProgressionChart } from './components/ProgressionChart';
import { TopBar } from './components/TopBar';
import {
  INITIAL_USERS,
  MUSCLE_DEFAULT_EXERCISE,
  normalizeExerciseKey,
  shiftIsoDate,
  toDateKey,
} from './data/telemetry';
import {
  ApiError,
  compareUsers,
  createUser,
  deleteMeal,
  getCurrentUser,
  getDashboard,
  getUsers,
  getWorkouts,
  logMeal,
  logout,
  logWorkout,
  setUnauthorizedHandler,
  updateUser,
  type BackendUser,
  type DashboardAnalyticsResponse,
  type LoggedMealResponse,
  type WorkoutSessionRecord,
} from './lib/api';
import type {
  AnatomyView,
  AppTab,
  ExerciseCatalogItem,
  ExerciseKey,
  ExerciseProgression,
  Granularity,
  MealEntry,
  MuscleId,
  MuscleStatus,
  ProfileMode,
  ProgressionPoint,
  StreakTierLabel,
  ThemePreference,
  UserId,
  UserMetrics,
  UserTelemetry,
} from './types';

const CUSTOM_EXERCISES_KEY = '100pushups_custom_exercises_v1';
const THEME_STORAGE_KEY = '100pushups_theme_v1';

function parseTabFromHash(): AppTab {
  const hash = window.location.hash;
  if (hash === '#/body') return 'body';
  if (hash === '#/nutrition') return 'nutrition';
  if (hash === '#/profile' || hash === '#/metrics') return 'profile';
  return 'today';
}

function loadThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
    return 'system';
  } catch {
    return 'system';
  }
}

function createEmptyTelemetry(template: UserTelemetry): UserTelemetry {
  return {
    ...structuredClone(template),
    streakDays: 0,
    streakPoints: 0,
    streakShadeTier: 0,
    streakTierLabel: 'spark',
    nextTierLabel: null,
    nextTierPoints: null,
    pointsToNextTier: 0,
    gymDays: [],
    volumeTons: 0,
    uniqueMuscleHits: 0,
    proteinHit: 0,
    calorieHit: 0,
    carbsHit: 0,
    fatHit: 0,
    muscles: {
      chest: { name: 'Chest', hits: 0, last: 'Not yet' },
      shoulders: { name: 'Shoulders', hits: 0, last: 'Not yet' },
      triceps: { name: 'Triceps', hits: 0, last: 'Not yet' },
      biceps: { name: 'Biceps', hits: 0, last: 'Not yet' },
      back: { name: 'Back', hits: 0, last: 'Not yet' },
      core: { name: 'Core', hits: 0, last: 'Not yet' },
      quads: { name: 'Quads', hits: 0, last: 'Not yet' },
      hamstrings: { name: 'Hamstrings', hits: 0, last: 'Not yet' },
      calves: { name: 'Calves', hits: 0, last: 'Not yet' },
    },
    exerciseLabels: {},
    progression: {},
    meals: [],
    workouts: [],
  };
}

function loadInitialUsersState(): Record<UserId, UserTelemetry> {
  return {
    userA: createEmptyTelemetry(INITIAL_USERS.userA),
    userB: createEmptyTelemetry(INITIAL_USERS.userB),
  };
}

function loadCustomExercises(): ExerciseCatalogItem[] {
  try {
    const raw = localStorage.getItem(CUSTOM_EXERCISES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const EXERCISE_DISPLAY_LABELS: Record<string, string> = {
  all: 'All Lifts',
  bench_press: 'Bench Press',
  smith_squat: 'Smith Squat',
  db_chest_press: 'DB Chest',
  db_shoulder_press: 'DB Press',
  db_curl: 'DB Curl',
  hammer_curl: 'Hammer Curl',
  lat_pulldown: 'Lat Pulldown',
  barbell_row: 'Barbell Row',
  tricep_pushdown: 'Tricep Push',
  leg_press: 'Leg Press',
  romanian_deadlift: 'RDL',
  leg_curl: 'Leg Curl',
  cable_crunch: 'Cable Crunch',
  hanging_leg_raise: 'Leg Raise',
  ab_wheel: 'Ab Wheel',
  pushups: 'Pushups',
};

const FEATURED_EXERCISE_ORDER = [
  'all',
  'bench_press',
  'smith_squat',
  'hammer_curl',
  'db_chest_press',
  'db_shoulder_press',
  'db_curl',
];

function formatExerciseLabel(exerciseId: string): string {
  if (EXERCISE_DISPLAY_LABELS[exerciseId]) {
    return EXERCISE_DISPLAY_LABELS[exerciseId];
  }
  return exerciseId
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(' ');
}

function getIsoWeekLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `W${String(weekNo).padStart(2, '0')}`;
}

function formatRelativeDay(sessionDate: string, targetDate: string): string {
  const [sy, sm, sd] = sessionDate.split('-').map(Number);
  const [ty, tm, td] = targetDate.split('-').map(Number);
  const diffDays = Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(sy, sm - 1, sd)) / 86400000
  );
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return `${diffDays}d ago`;
}

function mapMuscleHeatmap(
  analytics: DashboardAnalyticsResponse,
  sessions: WorkoutSessionRecord[]
): Record<MuscleId, MuscleStatus> {
  const heatmap = analytics.muscle_heatmap ?? {};
  const lastDateByMuscle: Partial<Record<MuscleId, string>> = {};

  for (const session of sessions) {
    for (const rawGroup of session.muscle_groups) {
      const group = rawGroup.toLowerCase();
      const targets: MuscleId[] =
        group === 'legs'
          ? ['quads', 'hamstrings']
          : (group as MuscleId) in
              {
                chest: true,
                shoulders: true,
                triceps: true,
                biceps: true,
                back: true,
                core: true,
                quads: true,
                hamstrings: true,
                calves: true,
              }
            ? [group as MuscleId]
            : [];
      for (const muscleId of targets) {
        const prev = lastDateByMuscle[muscleId];
        if (!prev || session.session_date > prev) {
          lastDateByMuscle[muscleId] = session.session_date;
        }
      }
    }
  }

  const legsHits = heatmap.legs?.hits ?? 0;
  const resolveStatus = (id: MuscleId, label: string, hits: number): MuscleStatus => {
    const lastDate = lastDateByMuscle[id];
    return {
      name: label,
      hits,
      last: lastDate ? formatRelativeDay(lastDate, analytics.target_date) : 'Not yet',
    };
  };

  return {
    chest: resolveStatus('chest', 'Chest', heatmap.chest?.hits ?? 0),
    shoulders: resolveStatus('shoulders', 'Shoulders', heatmap.shoulders?.hits ?? 0),
    triceps: resolveStatus('triceps', 'Triceps', heatmap.triceps?.hits ?? 0),
    biceps: resolveStatus('biceps', 'Biceps', heatmap.biceps?.hits ?? 0),
    back: resolveStatus('back', 'Back', heatmap.back?.hits ?? 0),
    core: resolveStatus('core', 'Core', heatmap.core?.hits ?? 0),
    quads: resolveStatus('quads', 'Quads', (heatmap.quads?.hits ?? 0) + legsHits),
    hamstrings: resolveStatus(
      'hamstrings',
      'Hamstrings',
      (heatmap.hamstrings?.hits ?? 0) + legsHits
    ),
    calves: resolveStatus('calves', 'Calves', heatmap.calves?.hits ?? 0),
  };
}

function buildProgressionFromBackend(
  analytics: DashboardAnalyticsResponse,
  sessions: WorkoutSessionRecord[]
): {
  progression: Record<ExerciseKey, ExerciseProgression>;
  exerciseLabels: Record<ExerciseKey, string>;
} {
  const bySessionSummary = analytics.progression?.by_session ?? [];
  const byWeekSummary = analytics.progression?.by_week ?? [];
  if (bySessionSummary.length === 0 && sessions.length === 0) {
    return {progression: {}, exerciseLabels: {}};
  }

  const perExerciseSession: Record<string, ProgressionPoint[]> = {};
  const perExerciseWeekBuckets: Record<string, Map<string, ProgressionPoint[]>> = {};
  const perExerciseCounter: Record<string, number> = {};

  sessions.forEach((session) => {
    const sessionBest: Record<string, {w: number; r: number}> = {};
    for (const set of session.sets) {
      const exId = set.exercise_id;
      const existing = sessionBest[exId];
      if (!existing || set.weight_kg > existing.w) {
        sessionBest[exId] = {w: set.weight_kg, r: set.reps};
      }
    }
    const weekLabel = getIsoWeekLabel(session.session_date);
    for (const [exId, best] of Object.entries(sessionBest)) {
      if (!perExerciseSession[exId]) {
        perExerciseSession[exId] = [];
        perExerciseWeekBuckets[exId] = new Map();
        perExerciseCounter[exId] = 0;
      }
      perExerciseCounter[exId] += 1;
      const pt: ProgressionPoint = {
        l: `S${perExerciseCounter[exId]}`,
        w: best.w,
        r: best.r,
      };
      perExerciseSession[exId].push(pt);
      const weekBucket = perExerciseWeekBuckets[exId].get(weekLabel) ?? [];
      weekBucket.push(pt);
      perExerciseWeekBuckets[exId].set(weekLabel, weekBucket);
    }
  });

  const progression: Record<ExerciseKey, ExerciseProgression> = {};
  const exerciseLabels: Record<ExerciseKey, string> = {};

  if (bySessionSummary.length > 0) {
    progression.all = {
      session: bySessionSummary.map((s, idx) => ({
        l: `S${idx + 1}`,
        w: s.max_weight_kg,
        r: s.set_count,
      })),
      week: byWeekSummary.map((w) => ({
        l: w.week.replace(/^\d{4}-/, ''),
        w: w.max_weight_kg,
        r: w.session_count,
      })),
    };
    exerciseLabels.all = formatExerciseLabel('all');
  }

  const orderedIds = [
    ...FEATURED_EXERCISE_ORDER.filter((id) => id !== 'all' && perExerciseSession[id]),
    ...Object.keys(perExerciseSession)
      .filter((id) => !FEATURED_EXERCISE_ORDER.includes(id))
      .sort(),
  ];

  for (const exId of orderedIds) {
    const weekPoints: ProgressionPoint[] = [];
    for (const [weekLabel, pts] of perExerciseWeekBuckets[exId].entries()) {
      const peak = pts.reduce((best, cur) => (cur.w >= best.w ? cur : best), pts[0]);
      weekPoints.push({l: weekLabel, w: peak.w, r: peak.r});
    }
    progression[exId] = {
      session: perExerciseSession[exId],
      week: weekPoints,
    };
    exerciseLabels[exId] = formatExerciseLabel(exId);
  }

  return {progression, exerciseLabels};
}

function mapMealsFromBackend(remoteMeals: LoggedMealResponse[]): MealEntry[] {
  return remoteMeals.map((m) => ({
    id: m.log_id,
    name: `${m.name} (${m.quantity} ${m.base_unit})`,
    protein: Number(m.protein_g.toFixed(1)),
    calories: Math.round(m.calories),
    carbs: Number(m.carbs_g.toFixed(1)),
    fat: Number(m.fat_g.toFixed(1)),
    loggedAt: m.logged_at,
  }));
}

function applyDashboardTelemetry(
  current: UserTelemetry,
  analytics: DashboardAnalyticsResponse,
  sessions: WorkoutSessionRecord[],
  remoteMeals?: LoggedMealResponse[]
): UserTelemetry {
  const normalizedBodyType =
    analytics.body_model_type === 'endomorph' ? 'endomorph' : 'mesomorph';
  const windowStart = shiftIsoDate(
    analytics.target_date,
    -(Math.max(1, analytics.days_window) - 1)
  );
  const weeklyVolumeKg = (analytics.progression?.by_session ?? [])
    .filter((s) => s.session_date >= windowStart && s.session_date <= analytics.target_date)
    .reduce((sum, s) => sum + s.total_volume_kg, 0);

  const gymDays = Array.from(
    new Set([
      ...sessions.map((s) => s.session_date),
      ...(analytics.progression?.by_session ?? []).map((s) => s.session_date),
    ])
  ).sort();

  const {progression, exerciseLabels} = buildProgressionFromBackend(analytics, sessions);
  const syncedMeals = analytics.logged_meals ?? remoteMeals;
  const uniqueMuscleHits = Object.values(analytics.muscle_heatmap ?? {}).reduce(
    (sum, entry) => sum + (entry?.hits ?? 0),
    0
  );

  return {
    ...current,
    label: analytics.display_name || current.label,
    streakDays: analytics.streak.streak_days,
    streakPoints: analytics.streak.streak_points ?? 0,
    streakShadeTier: analytics.streak.shade_tier ?? 0,
    streakTierLabel: (analytics.streak.tier_label as StreakTierLabel) ?? 'spark',
    nextTierLabel: analytics.streak.next_tier_label ?? null,
    nextTierPoints: analytics.streak.next_tier_points ?? null,
    pointsToNextTier: analytics.streak.points_to_next_tier ?? 0,
    gymDays,
    volumeTons: Number((weeklyVolumeKg / 1000).toFixed(1)),
    uniqueMuscleHits,
    proteinHit: Number(analytics.nutrition.consumed_protein_g.toFixed(1)),
    proteinTarget: analytics.nutrition.target_protein_g,
    calorieHit: Math.round(analytics.nutrition.consumed_calories),
    calorieTarget: analytics.nutrition.target_calories,
    carbsHit: Number((analytics.nutrition.consumed_carbs_g ?? 0).toFixed(1)),
    carbsTarget: Math.round(analytics.nutrition.target_carbs_g ?? current.carbsTarget),
    fatHit: Number((analytics.nutrition.consumed_fat_g ?? 0).toFixed(1)),
    fatTarget: Math.round(analytics.nutrition.target_fat_g ?? current.fatTarget),
    meals: syncedMeals ? mapMealsFromBackend(syncedMeals) : current.meals,
    metrics: {
      ...current.metrics,
      bodyType: normalizedBodyType,
    },
    muscles: mapMuscleHeatmap(analytics, sessions),
    exerciseLabels,
    progression,
  };
}

function applyBackendProfile(
  current: UserTelemetry,
  remote: BackendUser
): UserTelemetry {
  const normalizedBodyType =
    remote.body_model_type === 'endomorph' ? 'endomorph' : 'mesomorph';
  const weeklySchedule = remote.weekly_schedule
    ? {
        ...current.metrics.weeklySchedule,
        ...remote.weekly_schedule,
      }
    : current.metrics.weeklySchedule;
  return {
    ...current,
    label: remote.display_name || current.label,
    calorieTarget: remote.daily_calorie_target,
    proteinTarget: remote.daily_protein_target_g,
    carbsTarget: remote.daily_carbs_target_g ?? current.carbsTarget,
    fatTarget: remote.daily_fat_target_g ?? current.fatTarget,
    metrics: {
      ...current.metrics,
      bodyType: normalizedBodyType,
      weightKg: remote.weight_kg ?? current.metrics.weightKg,
      heightCm: remote.height_cm ?? current.metrics.heightCm,
      age: remote.age ?? current.metrics.age,
      bodyFatPct: remote.body_fat_pct ?? current.metrics.bodyFatPct,
      goal: (remote.training_goal as UserMetrics['goal']) ?? current.metrics.goal,
      routineName: remote.routine_name ?? current.metrics.routineName,
      daysPerWeek: remote.days_per_week ?? current.metrics.daysPerWeek,
      weeklySchedule: weeklySchedule as UserMetrics['weeklySchedule'],
      notes: remote.notes ?? current.metrics.notes,
    },
  };
}

function backendIdToSlot(userId: 'user_a' | 'user_b'): UserId {
  return userId === 'user_b' ? 'userB' : 'userA';
}

export default function App() {
  const [authStatus, setAuthStatus] = useState<'checking' | 'authenticated' | 'unauthenticated'>(
    'checking'
  );
  const [authenticatedBackendId, setAuthenticatedBackendId] = useState<'user_a' | 'user_b' | null>(
    null
  );
  const [sessionExpired, setSessionExpired] = useState(false);
  const [users, setUsers] = useState<Record<UserId, UserTelemetry>>(() =>
    loadInitialUsersState()
  );
  const [backendUserIds, setBackendUserIds] = useState<Record<UserId, string>>({
    userA: 'user_a',
    userB: 'user_b',
  });
  const [usersReady, setUsersReady] = useState(false);
  const [sessionsA, setSessionsA] = useState<WorkoutSessionRecord[]>([]);
  const [sessionsB, setSessionsB] = useState<WorkoutSessionRecord[]>([]);
  const [customExercises, setCustomExercises] = useState<ExerciseCatalogItem[]>(() =>
    loadCustomExercises()
  );
  const [themePreference, setThemePreference] = useState<ThemePreference>(() =>
    loadThemePreference()
  );
  const todayDate = toDateKey(new Date());
  const [selectedDate, setSelectedDate] = useState<string>(() => todayDate);
  const [activeTab, setActiveTab] = useState<AppTab>(() => parseTabFromHash());
  const [profile, setProfile] = useState<ProfileMode>('userA');
  const [anatomyView, setAnatomyView] = useState<AnatomyView>('front');
  const [exercise, setExercise] = useState<ExerciseKey>('bench_press');
  const [granularity, setGranularity] = useState<Granularity>('session');

  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [mealModalOpen, setMealModalOpen] = useState(false);
  const [workoutModalOpen, setWorkoutModalOpen] = useState(false);
  const [workoutModalContext, setWorkoutModalContext] = useState<{
    userId: UserId;
    muscle: MuscleId | null;
    exercise: ExerciseKey;
  }>({
    userId: 'userA',
    muscle: null,
    exercise: 'bench_press',
  });
  const renameTimersRef = useRef<Partial<Record<UserId, number>>>({});

  const clearSessionState = (expired: boolean) => {
    for (const timer of Object.values(renameTimersRef.current)) {
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    }
    renameTimersRef.current = {};
    setAuthenticatedBackendId(null);
    setUsersReady(false);
    setUsers(loadInitialUsersState());
    setSessionsA([]);
    setSessionsB([]);
    setAiDrawerOpen(false);
    setMealModalOpen(false);
    setWorkoutModalOpen(false);
    setSessionExpired(expired);
    setAuthStatus('unauthenticated');
  };

  // Register global 401 handler so expired sessions cleanly redirect back to LoginScreen.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSessionState(true);
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, []);

  // Verify existing HTTP-only session cookie on app boot.
  useEffect(() => {
    let cancelled = false;

    const checkSession = async () => {
      try {
        const session = await getCurrentUser();
        if (cancelled) return;
        setAuthenticatedBackendId(session.user_id);
        setProfile(backendIdToSlot(session.user_id));
        setSessionExpired(false);
        setAuthStatus('authenticated');
      } catch (err) {
        if (cancelled) return;
        if (!(err instanceof ApiError && err.status === 401)) {
          console.warn('Unable to verify session:', err);
        }
        setAuthenticatedBackendId(null);
        setAuthStatus('unauthenticated');
      }
    };

    void checkSession();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load backend profiles from SQLite after authentication, bootstrapping own profile if missing
  useEffect(() => {
    if (authStatus !== 'authenticated' || !authenticatedBackendId) return;
    let cancelled = false;

    const bootstrapAndLoadUsers = async () => {
      try {
        let list = await getUsers();
        const defaultPayloads = [
          {
            user_id: 'user_a',
            display_name: INITIAL_USERS.userA.label,
            body_model_type: INITIAL_USERS.userA.metrics.bodyType,
            daily_calorie_target: INITIAL_USERS.userA.calorieTarget,
            daily_protein_target_g: INITIAL_USERS.userA.proteinTarget,
            daily_carbs_target_g: INITIAL_USERS.userA.carbsTarget,
            daily_fat_target_g: INITIAL_USERS.userA.fatTarget,
            weight_kg: INITIAL_USERS.userA.metrics.weightKg,
            height_cm: INITIAL_USERS.userA.metrics.heightCm,
            age: INITIAL_USERS.userA.metrics.age,
            body_fat_pct: INITIAL_USERS.userA.metrics.bodyFatPct,
            training_goal: INITIAL_USERS.userA.metrics.goal,
            routine_name: INITIAL_USERS.userA.metrics.routineName,
            days_per_week: INITIAL_USERS.userA.metrics.daysPerWeek,
            weekly_schedule: INITIAL_USERS.userA.metrics.weeklySchedule,
            notes: INITIAL_USERS.userA.metrics.notes,
          },
          {
            user_id: 'user_b',
            display_name: INITIAL_USERS.userB.label,
            body_model_type: INITIAL_USERS.userB.metrics.bodyType,
            daily_calorie_target: INITIAL_USERS.userB.calorieTarget,
            daily_protein_target_g: INITIAL_USERS.userB.proteinTarget,
            daily_carbs_target_g: INITIAL_USERS.userB.carbsTarget,
            daily_fat_target_g: INITIAL_USERS.userB.fatTarget,
            weight_kg: INITIAL_USERS.userB.metrics.weightKg,
            height_cm: INITIAL_USERS.userB.metrics.heightCm,
            age: INITIAL_USERS.userB.metrics.age,
            body_fat_pct: INITIAL_USERS.userB.metrics.bodyFatPct,
            training_goal: INITIAL_USERS.userB.metrics.goal,
            routine_name: INITIAL_USERS.userB.metrics.routineName,
            days_per_week: INITIAL_USERS.userB.metrics.daysPerWeek,
            weekly_schedule: INITIAL_USERS.userB.metrics.weeklySchedule,
            notes: INITIAL_USERS.userB.metrics.notes,
          },
        ];

        const ownExists = list.some((u) => u.user_id === authenticatedBackendId);
        if (!ownExists) {
          const ownPayload = defaultPayloads.find((p) => p.user_id === authenticatedBackendId);
          if (ownPayload) {
            try {
              await createUser(ownPayload);
            } catch (err) {
              if (!(err instanceof ApiError && err.status === 409)) {
                throw err;
              }
            }
            list = await getUsers();
          }
        }

        if (cancelled || list.length === 0) return;

        const slotA = list.find((u) => u.user_id === 'user_a') ?? list[0];
        const slotB =
          list.find((u) => u.user_id === 'user_b' && u.user_id !== slotA.user_id) ??
          list.find((u) => u.user_id !== slotA.user_id) ??
          slotA;

        setBackendUserIds({
          userA: slotA.user_id,
          userB: slotB.user_id,
        });

        setUsers((prev) => ({
          userA: applyBackendProfile(prev.userA, slotA),
          userB: applyBackendProfile(prev.userB, slotB),
        }));
        setUsersReady(true);
      } catch (err) {
        console.warn('Unable to load backend user profiles:', err);
      }
    };

    void bootstrapAndLoadUsers();
    return () => {
      cancelled = true;
    };
  }, [authStatus, authenticatedBackendId]);

  const setSessionsForSlot = (slot: UserId, sessions: WorkoutSessionRecord[]) => {
    if (slot === 'userB') setSessionsB(sessions);
    else setSessionsA(sessions);
  };

  const refreshSlotTelemetry = async (
    targetSlot: UserId,
    signal?: AbortSignal,
    dateOverride?: string
  ): Promise<void> => {
    const activeBackendId = backendUserIds[targetSlot];
    const effectiveDate = dateOverride ?? selectedDate;
    const [dashboard, sessions] = await Promise.all([
      getDashboard(activeBackendId, {targetDate: effectiveDate, daysWindow: 7, signal}),
      getWorkouts(activeBackendId, {endDate: effectiveDate, signal}),
    ]);
    if (signal?.aborted) return;
    setSessionsForSlot(targetSlot, sessions);
    setUsers((prev) => ({
      ...prev,
      [targetSlot]: applyDashboardTelemetry(
        prev[targetSlot],
        dashboard,
        sessions,
        dashboard.logged_meals
      ),
    }));
  };

  // Fetch live dashboard & comparison analytics whenever profile mode, user IDs, or selectedDate change
  useEffect(() => {
    if (!usersReady) return;

    const controller = new AbortController();

    const syncLiveTelemetry = async () => {
      try {
        if (profile === 'compare') {
          const [cmp, fetchedA, fetchedB] = await Promise.all([
            compareUsers(
              backendUserIds.userA,
              backendUserIds.userB,
              selectedDate,
              controller.signal
            ),
            getWorkouts(backendUserIds.userA, {endDate: selectedDate, signal: controller.signal}),
            getWorkouts(backendUserIds.userB, {endDate: selectedDate, signal: controller.signal}),
          ]);
          if (controller.signal.aborted) return;
          setSessionsA(fetchedA);
          setSessionsB(fetchedB);
          setUsers((prev) => ({
            userA: applyDashboardTelemetry(
              prev.userA,
              cmp.user_a,
              fetchedA,
              cmp.user_a.logged_meals
            ),
            userB: applyDashboardTelemetry(
              prev.userB,
              cmp.user_b,
              fetchedB,
              cmp.user_b.logged_meals
            ),
          }));
        } else {
          await refreshSlotTelemetry(profile, controller.signal, selectedDate);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        console.warn('Unable to fetch live dashboard telemetry:', err);
      }
    };

    void syncLiveTelemetry();
    return () => {
      controller.abort();
    };
  }, [usersReady, profile, backendUserIds, selectedDate]);

  // Apply light/dark theme respecting prefers-color-scheme when set to 'system'
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const isDark =
        themePreference === 'dark' || (themePreference === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', isDark);
    };
    apply();
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themePreference);
    } catch {
      // Ignore storage quota errors
    }
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [themePreference]);

  const selectTab = (tab: AppTab) => {
    setActiveTab(tab);
    const nextHash = tab === 'today' ? '#/' : `#/${tab}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const handleHashChange = () => {
      setActiveTab(parseTabFromHash());
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_EXERCISES_KEY, JSON.stringify(customExercises));
    } catch {
      // Ignore storage quota errors
    }
  }, [customExercises]);

  const handleAddCustomExercise = (
    name: string,
    muscle: MuscleId,
    isBodyweight: boolean
  ): ExerciseCatalogItem => {
    const trimmed = name.trim();
    const key = normalizeExerciseKey(trimmed, customExercises);
    const existing = customExercises.find((c) => c.key === key);
    if (existing) return existing;

    const item: ExerciseCatalogItem = {
      key,
      label: trimmed,
      shortLabel: trimmed.length > 16 ? `${trimmed.slice(0, 15)}…` : trimmed,
      muscle,
      isBodyweight,
      isCustom: true,
    };
    setCustomExercises((prev) => [item, ...prev]);
    return item;
  };

  const handleDeleteCustomExercise = (key: string) => {
    setCustomExercises((prev) => prev.filter((c) => c.key !== key));
  };

  const handleRenameUser = (userId: UserId, nextLabel: string) => {
    const trimmed = nextLabel.trim().slice(0, 16);
    if (!trimmed) return;
    const targetBackendId = backendUserIds[userId];
    if (authenticatedBackendId && targetBackendId !== authenticatedBackendId) {
      return;
    }
    setUsers((prev) => ({
      ...prev,
      [userId]: {
        ...prev[userId],
        label: trimmed,
      },
    }));
    const existingTimer = renameTimersRef.current[userId];
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }
    renameTimersRef.current[userId] = window.setTimeout(() => {
      void updateUser(targetBackendId, { display_name: trimmed }).catch((err) => {
        console.warn('Unable to persist nickname:', err);
      });
    }, 400);
  };

  const handleSaveProfile = async (
    userId: UserId,
    updates: {
      displayName?: string;
      metrics: UserMetrics;
      proteinTarget: number;
      calorieTarget: number;
      carbsTarget: number;
      fatTarget: number;
    }
  ): Promise<void> => {
    const targetBackendId = backendUserIds[userId];
    if (authenticatedBackendId && targetBackendId !== authenticatedBackendId) {
      throw new Error('You can only edit your own profile.');
    }
    const existingTimer = renameTimersRef.current[userId];
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      delete renameTimersRef.current[userId];
    }
    const updatedRemote = await updateUser(targetBackendId, {
      ...(updates.displayName ? { display_name: updates.displayName } : {}),
      body_model_type: updates.metrics.bodyType,
      daily_calorie_target: updates.calorieTarget,
      daily_protein_target_g: updates.proteinTarget,
      daily_carbs_target_g: updates.carbsTarget,
      daily_fat_target_g: updates.fatTarget,
      weight_kg: updates.metrics.weightKg,
      height_cm: updates.metrics.heightCm,
      age: updates.metrics.age,
      body_fat_pct: updates.metrics.bodyFatPct,
      training_goal: updates.metrics.goal,
      routine_name: updates.metrics.routineName,
      days_per_week: updates.metrics.daysPerWeek,
      weekly_schedule: updates.metrics.weeklySchedule,
      notes: updates.metrics.notes,
    });
    setUsers((prev) => ({
      ...prev,
      [userId]: applyBackendProfile(prev[userId], updatedRemote),
    }));
  };

  const handleLogMeal = async (
    userId: UserId,
    payload: { food_id: string; quantity: number; logged_date: string; unit?: string }
  ): Promise<LoggedMealResponse> => {
    if (!usersReady) {
      throw new Error('User profiles are still loading. Please try again.');
    }
    const targetBackendId = backendUserIds[userId];
    const logged = await logMeal({
      user_id: targetBackendId,
      food_id: payload.food_id,
      quantity: payload.quantity,
      logged_date: payload.logged_date,
      unit: payload.unit,
    });

    const entry: MealEntry = {
      id: logged.log_id,
      name: `${logged.name} (${logged.quantity} ${logged.base_unit})`,
      protein: Number(logged.protein_g.toFixed(1)),
      calories: Math.round(logged.calories),
      carbs: Number(logged.carbs_g.toFixed(1)),
      fat: Number(logged.fat_g.toFixed(1)),
      loggedAt: logged.logged_at,
    };

    if (payload.logged_date === selectedDate) {
      setUsers((prev) => ({
        ...prev,
        [userId]: {
          ...prev[userId],
          meals: [entry, ...prev[userId].meals],
        },
      }));
    } else {
      setSelectedDate(payload.logged_date);
    }

    try {
      await refreshSlotTelemetry(userId, undefined, payload.logged_date);
    } catch (err) {
      console.warn('Meal logged but dashboard refresh failed:', err);
    }
    return logged;
  };

  const handleDeleteMeal = async (userId: UserId, mealId: string): Promise<void> => {
    const targetBackendId = backendUserIds[userId];
    await deleteMeal(targetBackendId, mealId);
    setUsers((prev) => ({
      ...prev,
      [userId]: {
        ...prev[userId],
        meals: prev[userId].meals.filter((m) => m.id !== mealId),
      },
    }));
    try {
      await refreshSlotTelemetry(userId, undefined, selectedDate);
    } catch (err) {
      console.warn('Meal deleted but dashboard refresh failed:', err);
    }
  };

  const handleToggleGymDay = (userId: UserId, dateKey: string) => {
    // Local-only calendar affordance anchored to the selected date.
    // Gym days are otherwise derived from backend sessions on every refresh;
    // never overwrite the backend streak here (meals + workouts).
    setUsers((prev) => {
      const target = prev[userId];
      const exists = target.gymDays.includes(dateKey);
      const nextGymDays = exists
        ? target.gymDays.filter((d) => d !== dateKey)
        : [...target.gymDays, dateKey].sort();
      return {
        ...prev,
        [userId]: {
          ...target,
          gymDays: nextGymDays,
        },
      };
    });
  };

  const handleLogWorkout = async (
    userId: UserId,
    payload: {
      exercise: ExerciseKey;
      exerciseName: string;
      muscle: MuscleId;
      weight: number;
      reps: number;
      sets: number;
      session_date: string;
      isBodyweight?: boolean;
    }
  ): Promise<void> => {
    if (!usersReady) {
      throw new Error('User profiles are still loading. Please try again.');
    }
    const targetBackendId = backendUserIds[userId];
    const targetSessionDate = payload.session_date || selectedDate;
    const sets = Array.from({ length: payload.sets }, () => ({
      exercise_id: payload.exercise,
      muscle_group: payload.muscle.toLowerCase(),
      weight_kg: payload.weight,
      reps: payload.reps,
      is_bodyweight: payload.isBodyweight ?? payload.weight === 0,
    }));

    await logWorkout({
      user_id: targetBackendId,
      sets,
      session_date: targetSessionDate,
    });

    if (targetSessionDate !== selectedDate) {
      setSelectedDate(targetSessionDate);
    }
    try {
      await refreshSlotTelemetry(userId, undefined, targetSessionDate);
    } catch (err) {
      console.warn('Workout logged but dashboard refresh failed:', err);
    }
    setExercise(payload.exercise);
  };

  const handleSelectMuscle = (userId: UserId, muscle: MuscleId) => {
    setWorkoutModalContext({
      userId,
      muscle,
      exercise: MUSCLE_DEFAULT_EXERCISE[muscle],
    });
    setWorkoutModalOpen(true);
  };

  const handleOpenWorkoutModal = () => {
    setWorkoutModalContext({
      userId: profile === 'userB' ? 'userB' : 'userA',
      muscle: null,
      exercise,
    });
    setWorkoutModalOpen(true);
  };

  const handleResetDefaults = () => {
    // Local-only reset: clear the custom exercise library kept in localStorage.
    // Backend SQLite data (meals, workouts, profiles) is intentionally untouched
    // and will be re-fetched on the next dashboard sync.
    setCustomExercises([]);
    try {
      localStorage.removeItem(CUSTOM_EXERCISES_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const handleLoginSuccess = (userId: 'user_a' | 'user_b') => {
    setAuthenticatedBackendId(userId);
    setProfile(backendIdToSlot(userId));
    setSessionExpired(false);
    setAuthStatus('authenticated');
  };

  const handleLogout = () => {
    void logout()
      .catch((err) => {
        console.warn('Logout request failed:', err);
      })
      .finally(() => {
        clearSessionState(false);
      });
  };

  if (authStatus === 'checking') {
    return (
      <div className="min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--text-secondary)] flex items-center justify-center px-4">
        <span className="text-[14px] font-medium">Loading session...</span>
      </div>
    );
  }

  if (authStatus === 'unauthenticated') {
    return (
      <LoginScreen
        onLoginSuccess={handleLoginSuccess}
        sessionExpired={sessionExpired}
      />
    );
  }

  const authenticatedSlotId = authenticatedBackendId
    ? backendIdToSlot(authenticatedBackendId)
    : null;

  const hasCustomLogs = customExercises.length > 0;

  const activeEditableUserId: UserId = profile === 'userB' ? 'userB' : 'userA';
  const activeNutritionUser = users[activeEditableUserId];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={selectTab}
        profile={profile}
        onProfileChange={setProfile}
        userALabel={users.userA.label}
        userBLabel={users.userB.label}
        notesOpen={aiDrawerOpen}
        onToggleNotes={() => setAiDrawerOpen((prev) => !prev)}
        selectedDate={selectedDate}
        todayDate={todayDate}
        onDateChange={setSelectedDate}
      />

      <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 pt-5 sm:pt-6 pb-28 md:pb-8 flex flex-col gap-6">
        {activeTab === 'today' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left Column: Strength Progression Chart */}
            <div className="lg:col-span-4 order-2 lg:order-1 h-full flex flex-col justify-between">
              <ProgressionChart
                profile={profile}
                exercise={exercise}
                granularity={granularity}
                onExerciseChange={setExercise}
                onGranularityChange={setGranularity}
                userA={users.userA}
                userB={users.userB}
                customExercises={customExercises}
              />
            </div>

            {/* Center Hero Column: Body Silhouette + Streak + Controls */}
            <div className="lg:col-span-4 order-1 lg:order-2 h-full flex flex-col justify-between items-center">
              <BodySilhouette
                profile={profile}
                anatomyView={anatomyView}
                onAnatomyViewChange={setAnatomyView}
                userA={users.userA}
                userB={users.userB}
                selectedDate={selectedDate}
                onSelectMuscle={handleSelectMuscle}
                onOpenWorkoutModal={handleOpenWorkoutModal}
                onToggleGymDay={handleToggleGymDay}
                heroLayout="compact"
              />
            </div>

            {/* Right Column: Nutrition / Macro Rings */}
            <div className="lg:col-span-4 order-3 h-full flex flex-col justify-between">
              <MacroRings
                profile={profile}
                userA={users.userA}
                userB={users.userB}
                onOpenMealModal={() => setMealModalOpen(true)}
              />
            </div>
          </div>
        )}

        {activeTab === 'today' && (
          <TodayWorkoutCard
            profile={profile}
            userA={users.userA}
            userB={users.userB}
            sessionsA={sessionsA}
            sessionsB={sessionsB}
            customExercises={customExercises}
            selectedDate={selectedDate}
            onLogWorkout={handleOpenWorkoutModal}
          />
        )}

        {activeTab === 'body' && (
          <div className="flex flex-col gap-8">
            <BodySilhouette
              profile={profile}
              anatomyView={anatomyView}
              onAnatomyViewChange={setAnatomyView}
              userA={users.userA}
              userB={users.userB}
              selectedDate={selectedDate}
              onSelectMuscle={handleSelectMuscle}
              onOpenWorkoutModal={handleOpenWorkoutModal}
              onToggleGymDay={handleToggleGymDay}
              heroLayout="focused"
            />

            <ProgressionChart
              profile={profile}
              exercise={exercise}
              granularity={granularity}
              onExerciseChange={setExercise}
              onGranularityChange={setGranularity}
              userA={users.userA}
              userB={users.userB}
              customExercises={customExercises}
            />

            <TodayWorkoutCard
              profile={profile}
              userA={users.userA}
              userB={users.userB}
              sessionsA={sessionsA}
              sessionsB={sessionsB}
              customExercises={customExercises}
              selectedDate={selectedDate}
              onLogWorkout={handleOpenWorkoutModal}
            />
          </div>
        )}

        {activeTab === 'nutrition' && (
          <div className="w-full flex flex-col gap-6">
            <div>
              <h1 className="text-[34px] leading-[40px] font-semibold tracking-[-0.025em] text-[var(--text-primary)]">
                Nutrition
              </h1>
              <p className="text-[15px] leading-[22px] font-normal text-[var(--text-secondary)] mt-1">
                Daily macro rings and logged meals for{' '}
                {profile === 'compare'
                  ? `${users.userA.label} & ${users.userB.label}`
                  : activeNutritionUser.label}.
              </p>
            </div>

            <MacroRings
              profile={profile}
              userA={users.userA}
              userB={users.userB}
              onOpenMealModal={() => setMealModalOpen(true)}
            />

            <section className="flex flex-col gap-2">
              <div className="px-1 flex items-center justify-between">
                <h2 className="text-[13px] font-medium text-[var(--text-secondary)] uppercase tracking-[0.04em]">
                  Logged Meals ({activeNutritionUser.label})
                </h2>
                <span className="font-mono text-[13px] text-[var(--text-secondary)] tabular-nums">
                  {activeNutritionUser.meals.length} on {selectedDate}
                </span>
              </div>

              {activeNutritionUser.meals.length > 0 ? (
                <div className="rounded-[20px] bg-[var(--surface-1)] divide-y divide-[var(--separator)]">
                  {activeNutritionUser.meals.map((meal) => (
                    <div
                      key={meal.id}
                      className="px-4 py-3 min-h-[56px] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-[15px] font-medium text-[var(--text-primary)] truncate">
                          {meal.name}
                        </div>
                        <div className="font-mono text-[13px] text-[var(--text-secondary)] tabular-nums mt-0.5">
                          {meal.protein}g P · {meal.calories} kcal · {meal.carbs}g C · {meal.fat}g F
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteMeal(activeEditableUserId, meal.id)}
                        aria-label={`Remove ${meal.name}`}
                        className="pressable min-w-[44px] min-h-[44px] rounded-[12px] text-[var(--text-secondary)] hover:text-[var(--accent-red)] inline-flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={2} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-[20px] bg-[var(--surface-1)] p-6 flex flex-col items-start gap-3">
                  <p className="text-[15px] font-normal text-[var(--text-secondary)]">
                    No meals logged on {selectedDate}. Describe what you ate and macros are looked up automatically.
                  </p>
                  <button
                    type="button"
                    onClick={() => setMealModalOpen(true)}
                    className="pressable min-h-[48px] px-5 rounded-[12px] bg-[#166534]/[0.13] hover:bg-[#166534]/[0.20] dark:bg-[#166534]/35 dark:hover:bg-[#166534]/45 backdrop-blur-md border border-[#166534]/20 dark:border-[#4ADE80]/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] text-[#14532D] dark:text-[#86EFAC] text-[15px] font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className="shrink-0"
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
                    <span>Log First Meal</span>
                  </button>
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'profile' && (
          <ProfileMetricsPage
            activeUserId={activeEditableUserId}
            onSelectUser={(uid) => setProfile(uid)}
            userA={users.userA}
            userB={users.userB}
            customExercises={customExercises}
            themePreference={themePreference}
            onThemeChange={setThemePreference}
            onSaveProfile={handleSaveProfile}
            onRenameUser={handleRenameUser}
            onAddCustomExercise={(name, muscle, isBw) => {
              handleAddCustomExercise(name, muscle, isBw);
            }}
            onDeleteCustomExercise={handleDeleteCustomExercise}
            authenticatedUserId={authenticatedSlotId}
            onSignOut={handleLogout}
          />
        )}
      </main>

      <LogMealModal
        open={mealModalOpen}
        onClose={() => setMealModalOpen(false)}
        profile={profile}
        selectedDate={selectedDate}
        todayDate={todayDate}
        userA={users.userA}
        userB={users.userB}
        backendUserIds={backendUserIds}
        onLogMeal={handleLogMeal}
        onDeleteMeal={handleDeleteMeal}
      />

      <LogWorkoutModal
        open={workoutModalOpen}
        onClose={() => setWorkoutModalOpen(false)}
        profile={profile}
        selectedDate={selectedDate}
        todayDate={todayDate}
        initialUser={workoutModalContext.userId}
        initialExercise={workoutModalContext.exercise}
        initialMuscle={workoutModalContext.muscle}
        users={[users.userA, users.userB]}
        customExercises={customExercises}
        backendUserIds={backendUserIds}
        onAddCustomExercise={handleAddCustomExercise}
        onLogWorkout={handleLogWorkout}
      />
      <AiCoachDrawer
        open={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        profile={profile}
        selectedDate={selectedDate}
        userA={users.userA}
        userB={users.userB}
        backendUserIds={backendUserIds}
        hasCustomLogs={hasCustomLogs}
        onResetDefaults={handleResetDefaults}
      />
    </div>
  );
}
