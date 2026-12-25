export interface BackendUser {
  user_id: string;
  display_name: string;
  body_model_type: string;
  daily_calorie_target: number;
  daily_protein_target_g: number;
  daily_carbs_target_g?: number;
  daily_fat_target_g?: number;
  weight_kg?: number | null;
  height_cm?: number | null;
  age?: number | null;
  body_fat_pct?: number | null;
  training_goal?: string | null;
  routine_name?: string | null;
  days_per_week?: number | null;
  weekly_schedule?: Record<string, string> | null;
  notes?: string | null;
  created_at: string;
}

export interface CreateUserPayload {
  user_id: string;
  display_name: string;
  body_model_type: string;
  daily_calorie_target: number;
  daily_protein_target_g: number;
  daily_carbs_target_g?: number;
  daily_fat_target_g?: number;
  weight_kg?: number | null;
  height_cm?: number | null;
  age?: number | null;
  body_fat_pct?: number | null;
  training_goal?: string | null;
  routine_name?: string | null;
  days_per_week?: number | null;
  weekly_schedule?: Record<string, string> | null;
  notes?: string | null;
}

export interface UpdateUserPayload {
  display_name?: string;
  body_model_type?: string;
  daily_calorie_target?: number;
  daily_protein_target_g?: number;
  daily_carbs_target_g?: number;
  daily_fat_target_g?: number;
  weight_kg?: number | null;
  height_cm?: number | null;
  age?: number | null;
  body_fat_pct?: number | null;
  training_goal?: string | null;
  routine_name?: string | null;
  days_per_week?: number | null;
  weekly_schedule?: Record<string, string> | null;
  notes?: string | null;
}

export interface NutritionSummary {
  target_date: string;
  target_calories: number;
  consumed_calories: number;
  remaining_calories: number;
  calorie_completion_pct: number;
  target_protein_g: number;
  consumed_protein_g: number;
  remaining_protein_g: number;
  protein_completion_pct: number;
  target_carbs_g?: number;
  consumed_carbs_g?: number;
  remaining_carbs_g?: number;
  carbs_completion_pct?: number;
  target_fat_g?: number;
  consumed_fat_g?: number;
  remaining_fat_g?: number;
  fat_completion_pct?: number;
  meal_count: number;
}

export interface HeatmapMuscleEntry {
  hits: number;
  status: 'rested' | 'active' | 'peak';
  color: string;
}

export interface StreakSummary {
  streak_days: number;
  streak_points: number;
  shade_tier: number;
  tier_label: 'spark' | 'ember' | 'blaze' | 'inferno' | string;
  next_tier_label?: string | null;
  next_tier_points?: number | null;
  points_to_next_tier?: number;
  active_today: boolean;
}

export interface ProgressionSessionPoint {
  session_number: number;
  session_date: string;
  max_weight_kg: number;
  total_volume_kg: number;
  set_count: number;
}

export interface ProgressionWeekPoint {
  week: string;
  session_count: number;
  max_weight_kg: number;
  total_volume_kg: number;
}

export interface ProgressionSummary {
  by_session: ProgressionSessionPoint[];
  by_week: ProgressionWeekPoint[];
  total_sessions: number;
  total_volume_kg: number;
}

export interface DashboardAnalyticsResponse {
  user_id: string;
  display_name: string;
  body_model_type: string;
  target_date: string;
  days_window: number;
  nutrition: NutritionSummary;
  logged_meals?: LoggedMealResponse[];
  muscle_heatmap: Record<string, HeatmapMuscleEntry>;
  streak: StreakSummary;
  progression: ProgressionSummary;
}

export interface CompareUsersResponse {
  target_date: string;
  user_a: DashboardAnalyticsResponse;
  user_b: DashboardAnalyticsResponse;
  deltas: {
    calories_diff: number;
    protein_diff_g: number;
    streak_diff_days: number;
    total_volume_diff_kg: number;
  };
}

export interface FoodCatalogItem {
  food_id: string;
  name: string;
  aliases: string | string[] | null;
  category: string;
  base_unit: string;
  base_amount: number;
  calories_per_base: number;
  protein_per_base_g: number;
  carbs_per_base_g: number | null;
  fat_per_base_g: number | null;
  source: string;
  priority: number;
}

export interface CustomFoodCreatePayload {
  name: string;
  base_unit: string;
  base_amount: number;
  calories_per_base: number;
  protein_per_base_g: number;
  carbs_per_base_g?: number;
  fat_per_base_g?: number;
  aliases?: string[];
  priority?: number;
  source?: 'CUSTOM_USER' | 'web_lookup';
}

export interface WebFoodLookupSource {
  title: string;
  url: string;
}

export interface WebFoodLookupResult {
  food_name: string;
  base_amount: number;
  base_unit: 'g' | 'ml' | 'piece' | 'serving';
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  preparation_note: string;
  confidence: 'low' | 'medium' | 'high';
  sources: WebFoodLookupSource[];
}

export interface ParsedMealCandidate {
  item: string;
  quantity: number;
  unit: string;
  matched: boolean;
  food_id: string | null;
  name: string | null;
  base_unit: string | null;
  base_amount: number | null;
  candidates?: Array<{
    food_id: string;
    name: string;
    base_unit: string;
    base_amount: number;
  }>;
}

export interface ParseMealResponse {
  items: ParsedMealCandidate[];
  fallback: boolean;
  message: string | null;
}

export interface LogMealPayload {
  user_id: string;
  food_id: string;
  quantity: number;
  logged_date?: string;
  unit?: string;
}

export interface LoggedMealResponse {
  log_id: string;
  user_id: string;
  food_id: string;
  quantity: number;
  computed_calories: number;
  computed_protein_g: number;
  logged_date: string;
  logged_at: string;
  name: string;
  base_unit: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface DeleteMealResponse {
  deleted: boolean;
  user_id: string;
  log_id: string;
}

export interface WorkoutSetInput {
  exercise_id: string;
  muscle_group: string;
  weight_kg: number;
  reps: number;
  is_bodyweight?: boolean;
}

export interface LogWorkoutPayload {
  user_id: string;
  sets: WorkoutSetInput[];
  session_date?: string;
  notes?: string;
}

export interface LogWorkoutResponse {
  session_id: string;
  user_id: string;
  session_number: number;
  session_date: string;
  sets_logged: number;
  total_volume_kg: number;
}

export interface WorkoutSetRecord {
  set_id: string;
  session_id: string;
  user_id: string;
  exercise_id: string;
  muscle_group: string;
  weight_kg: number;
  reps: number;
  is_bodyweight?: number | boolean;
  logged_at: string;
  session_number: number;
  session_date: string;
}

export interface WorkoutSessionRecord {
  session_id: string;
  user_id: string;
  session_number: number;
  session_date: string;
  sets: WorkoutSetRecord[];
  set_count: number;
  total_volume_kg: number;
  max_weight_kg: number;
  muscle_groups: string[];
}

export interface CoachSummaryResponse {
  markdown_table: string;
  coaching_bullets: string[];
  fallback: boolean;
}

export interface AuthSessionResponse {
  user_id: 'user_a' | 'user_b';
}

export interface LogoutResponse {
  logged_out: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/+$/, '');

function buildUrl(path: string, query?: Record<string, string | number | undefined | null>): string {
  const params = new URLSearchParams();
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        params.set(key, String(value));
      }
    }
  }
  const qs = params.toString();
  return `${API_BASE}${path}${qs ? `?${qs}` : ''}`;
}

interface ApiRequestOptions {
  skipAuthExpiredHandler?: boolean;
}

async function apiRequest<T>(
  path: string,
  init?: RequestInit,
  options?: ApiRequestOptions
): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.body ? {'Content-Type': 'application/json'} : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let detail = response.statusText || `Request failed (${response.status})`;
    try {
      const errBody = (await response.json()) as {detail?: string; error?: string};
      if (typeof errBody.detail === 'string' && errBody.detail.trim()) {
        detail = errBody.detail;
      } else if (typeof errBody.error === 'string' && errBody.error.trim()) {
        detail = errBody.error;
      }
    } catch {
      // Ignore non-JSON error responses
    }
    if (response.status === 401 && !options?.skipAuthExpiredHandler) {
      unauthorizedHandler?.();
    }
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

export function login(username: string, password: string): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>(
    buildUrl('/api/auth/login'),
    {
      method: 'POST',
      body: JSON.stringify({username, password}),
    },
    {skipAuthExpiredHandler: true}
  );
}

export function logout(): Promise<LogoutResponse> {
  return apiRequest<LogoutResponse>(
    buildUrl('/api/auth/logout'),
    {method: 'POST'},
    {skipAuthExpiredHandler: true}
  );
}

export function getCurrentUser(): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>(buildUrl('/api/auth/me'), undefined, {
    skipAuthExpiredHandler: true,
  });
}

export function getUsers(): Promise<BackendUser[]> {
  return apiRequest<BackendUser[]>(buildUrl('/api/users'));
}

export function createUser(payload: CreateUserPayload): Promise<BackendUser> {
  return apiRequest<BackendUser>(buildUrl('/api/users'), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateUser(userId: string, payload: UpdateUserPayload): Promise<BackendUser> {
  return apiRequest<BackendUser>(buildUrl(`/api/users/${encodeURIComponent(userId)}`), {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function getDashboard(
  userId: string,
  params?: {targetDate?: string; daysWindow?: number; signal?: AbortSignal}
): Promise<DashboardAnalyticsResponse> {
  return apiRequest<DashboardAnalyticsResponse>(
    buildUrl(`/api/dashboard/${encodeURIComponent(userId)}`, {
      date: params?.targetDate,
      days_window: params?.daysWindow,
    }),
    {signal: params?.signal}
  );
}

export function compareUsers(
  userA: string,
  userB: string,
  targetDate?: string,
  signal?: AbortSignal
): Promise<CompareUsersResponse> {
  return apiRequest<CompareUsersResponse>(
    buildUrl('/api/compare', {
      user_a: userA,
      user_b: userB,
      date: targetDate,
    }),
    {signal}
  );
}

export function searchFoods(query: string, limit = 10): Promise<FoodCatalogItem[]> {
  return apiRequest<FoodCatalogItem[]>(
    buildUrl('/api/foods/search', {
      q: query,
      limit,
    })
  );
}

export function lookupFoodOnWeb(query: string): Promise<WebFoodLookupResult> {
  return apiRequest<WebFoodLookupResult>(buildUrl('/api/foods/lookup'), {
    method: 'POST',
    body: JSON.stringify({query}),
  });
}

export function registerCustomFood(payload: CustomFoodCreatePayload): Promise<FoodCatalogItem> {
  return apiRequest<FoodCatalogItem>(buildUrl('/api/catalog/custom'), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function parseMealText(rawText: string): Promise<ParseMealResponse> {
  return apiRequest<ParseMealResponse>(buildUrl('/api/meals/parse'), {
    method: 'POST',
    body: JSON.stringify({raw_text: rawText}),
  });
}

export function getMeals(
  userId: string,
  params?: {targetDate?: string; startDate?: string; endDate?: string; signal?: AbortSignal}
): Promise<LoggedMealResponse[]> {
  return apiRequest<LoggedMealResponse[]>(
    buildUrl(`/api/meals/${encodeURIComponent(userId)}`, {
      date: params?.targetDate,
      start_date: params?.startDate,
      end_date: params?.endDate,
    }),
    {signal: params?.signal}
  );
}

export function logMeal(payload: LogMealPayload): Promise<LoggedMealResponse> {
  return apiRequest<LoggedMealResponse>(buildUrl('/api/meals'), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteMeal(userId: string, logId: string): Promise<DeleteMealResponse> {
  return apiRequest<DeleteMealResponse>(
    buildUrl(`/api/meals/${encodeURIComponent(userId)}/${encodeURIComponent(logId)}`),
    {method: 'DELETE'}
  );
}

export function logWorkout(payload: LogWorkoutPayload): Promise<LogWorkoutResponse> {
  return apiRequest<LogWorkoutResponse>(buildUrl('/api/workouts'), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getWorkouts(
  userId: string,
  params?: {startDate?: string; endDate?: string; signal?: AbortSignal}
): Promise<WorkoutSessionRecord[]> {
  return apiRequest<WorkoutSessionRecord[]>(
    buildUrl(`/api/workouts/${encodeURIComponent(userId)}`, {
      start_date: params?.startDate,
      end_date: params?.endDate,
    }),
    {signal: params?.signal}
  );
}

export function generateSummary(
  userId: string,
  targetDate?: string,
  signal?: AbortSignal
): Promise<CoachSummaryResponse> {
  return apiRequest<CoachSummaryResponse>(
    buildUrl(`/api/summary/${encodeURIComponent(userId)}`, {
      date: targetDate,
    }),
    {
      method: 'POST',
      body: JSON.stringify(targetDate ? {date: targetDate} : {}),
      signal,
    }
  );
}
