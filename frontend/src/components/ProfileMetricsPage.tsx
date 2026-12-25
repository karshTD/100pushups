import React, { useEffect, useState } from 'react';
import { Check, LogOut, Plus, Trash2 } from 'lucide-react';
import { DAYS_OF_WEEK, ROUTINE_PRESETS, TRAINING_GOALS } from '../data/telemetry';
import type {
  BodyType,
  DayOfWeek,
  ExerciseCatalogItem,
  MuscleId,
  ThemePreference,
  TrainingGoal,
  UserId,
  UserMetrics,
  UserTelemetry,
} from '../types';
import { IOSToggle, Stepper } from './AppleControls';
import { SegmentedControl } from './SegmentedControl';

interface ProfileMetricsPageProps {
  activeUserId: UserId;
  onSelectUser: (userId: UserId) => void;
  userA: UserTelemetry;
  userB: UserTelemetry;
  customExercises: ExerciseCatalogItem[];
  themePreference: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
  onSaveProfile: (
    userId: UserId,
    updates: {
      displayName?: string;
      metrics: UserMetrics;
      proteinTarget: number;
      calorieTarget: number;
      carbsTarget: number;
      fatTarget: number;
    }
  ) => Promise<void> | void;
  onRenameUser: (userId: UserId, label: string) => void;
  onAddCustomExercise: (name: string, muscle: MuscleId, isBodyweight: boolean) => void;
  onDeleteCustomExercise: (key: string) => void;
  authenticatedUserId?: UserId | null;
  onSignOut?: () => void;
}

const MUSCLE_OPTIONS: { id: MuscleId; label: string }[] = [
  { id: 'chest', label: 'Chest' },
  { id: 'shoulders', label: 'Shoulders' },
  { id: 'triceps', label: 'Triceps' },
  { id: 'biceps', label: 'Biceps' },
  { id: 'back', label: 'Back' },
  { id: 'core', label: 'Core' },
  { id: 'quads', label: 'Quads' },
  { id: 'hamstrings', label: 'Hamstrings' },
  { id: 'calves', label: 'Calves' },
];

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const BODY_TYPE_OPTIONS: { value: BodyType; label: string }[] = [
  { value: 'mesomorph', label: 'Mesomorph' },
  { value: 'endomorph', label: 'Endomorph' },
];

export const ProfileMetricsPage: React.FC<ProfileMetricsPageProps> = ({
  activeUserId,
  onSelectUser,
  userA,
  userB,
  customExercises,
  themePreference,
  onThemeChange,
  onSaveProfile,
  onRenameUser,
  onAddCustomExercise,
  onDeleteCustomExercise,
  authenticatedUserId,
  onSignOut,
}) => {
  const user = activeUserId === 'userB' ? userB : userA;
  const isReadOnlyProfile =
    authenticatedUserId != null && activeUserId !== authenticatedUserId;
  const canEditUserA = !authenticatedUserId || authenticatedUserId === 'userA';
  const canEditUserB = !authenticatedUserId || authenticatedUserId === 'userB';
  const userOptions: { value: UserId; label: string }[] = [
    { value: 'userA', label: userA.label },
    { value: 'userB', label: userB.label },
  ];

  const [nicknameA, setNicknameA] = useState(userA.label);
  const [nicknameB, setNicknameB] = useState(userB.label);

  useEffect(() => {
    setNicknameA(userA.label);
  }, [userA.label]);

  useEffect(() => {
    setNicknameB(userB.label);
  }, [userB.label]);

  const [weightKg, setWeightKg] = useState(String(user.metrics.weightKg));
  const [heightCm, setHeightCm] = useState(String(user.metrics.heightCm));
  const [age, setAge] = useState(user.metrics.age);
  const [bodyFatPct, setBodyFatPct] = useState(String(user.metrics.bodyFatPct));
  const [bodyType, setBodyType] = useState<BodyType>(user.metrics.bodyType);
  const [goal, setGoal] = useState<TrainingGoal>(user.metrics.goal);
  const [proteinTarget, setProteinTarget] = useState(String(user.proteinTarget));
  const [calorieTarget, setCalorieTarget] = useState(String(user.calorieTarget));
  const [carbsTarget, setCarbsTarget] = useState(String(user.carbsTarget));
  const [fatTarget, setFatTarget] = useState(String(user.fatTarget));
  const [routineName, setRoutineName] = useState(user.metrics.routineName);
  const [daysPerWeek, setDaysPerWeek] = useState(user.metrics.daysPerWeek);
  const [weeklySchedule, setWeeklySchedule] = useState<Record<DayOfWeek, string>>({
    ...user.metrics.weeklySchedule,
  });
  const [notes, setNotes] = useState(user.metrics.notes);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [newExName, setNewExName] = useState('');
  const [newExMuscle, setNewExMuscle] = useState<MuscleId>('chest');
  const [newExBodyweight, setNewExBodyweight] = useState(false);

  // Reset the editable form only when switching athletes or when the backend
  // profile itself changes (initial load, external edit). Dashboard telemetry
  // refreshes change protein/streak/volume but leave profile fields untouched,
  // so they must not wipe in-progress edits or hide the "Saved" confirmation.
  const lastActiveUserIdRef = React.useRef<UserId>(activeUserId);
  const profileSignature = JSON.stringify({
    w: user.metrics.weightKg,
    h: user.metrics.heightCm,
    a: user.metrics.age,
    bf: user.metrics.bodyFatPct,
    bt: user.metrics.bodyType,
    g: user.metrics.goal,
    p: user.proteinTarget,
    c: user.calorieTarget,
    cb: user.carbsTarget,
    f: user.fatTarget,
    r: user.metrics.routineName,
    d: user.metrics.daysPerWeek,
    ws: user.metrics.weeklySchedule,
    n: user.metrics.notes,
  });
  const lastProfileSigRef = React.useRef<string>(profileSignature);
  useEffect(() => {
    const switched = lastActiveUserIdRef.current !== activeUserId;
    const profileChanged = lastProfileSigRef.current !== profileSignature;
    if (switched || profileChanged) {
      lastActiveUserIdRef.current = activeUserId;
      lastProfileSigRef.current = profileSignature;
      setWeightKg(String(user.metrics.weightKg));
      setHeightCm(String(user.metrics.heightCm));
      setAge(user.metrics.age);
      setBodyFatPct(String(user.metrics.bodyFatPct));
      setBodyType(user.metrics.bodyType);
      setGoal(user.metrics.goal);
      setProteinTarget(String(user.proteinTarget));
      setCalorieTarget(String(user.calorieTarget));
      setCarbsTarget(String(user.carbsTarget));
      setFatTarget(String(user.fatTarget));
      setRoutineName(user.metrics.routineName);
      setDaysPerWeek(user.metrics.daysPerWeek);
      setWeeklySchedule({ ...user.metrics.weeklySchedule });
      setNotes(user.metrics.notes);
      if (switched) {
        setSavedNotice(false);
      }
    }
    // Depend on the serialized profile + active user only; telemetry changes are ignored.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUserId, profileSignature]);

  const wNum = Number(weightKg);
  const hNum = Number(heightCm);
  const bmi =
    Number.isFinite(wNum) && Number.isFinite(hNum) && wNum > 0 && hNum > 0
      ? (wNum / Math.pow(hNum / 100, 2)).toFixed(1)
      : '—';

  const bmiCategory =
    bmi === '—'
      ? ''
      : Number(bmi) < 18.5
        ? 'Underweight'
        : Number(bmi) < 25
          ? 'Optimal'
          : Number(bmi) < 30
            ? 'Athletic'
            : 'Elevated';

  const handlePresetChange = (presetName: string) => {
    const preset = ROUTINE_PRESETS.find((p) => p.name === presetName);
    if (!preset) return;
    setRoutineName(preset.name);
    setDaysPerWeek(preset.daysPerWeek);
    setWeeklySchedule({ ...preset.schedule });
    setSavedNotice(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSavedNotice(false);
    const safeWeight =
      Number.isFinite(wNum) && wNum > 20 ? Number(wNum.toFixed(1)) : user.metrics.weightKg;
    const safeHeight =
      Number.isFinite(hNum) && hNum > 80 ? Math.round(hNum) : user.metrics.heightCm;
    const safeBodyFat =
      Number.isFinite(Number(bodyFatPct)) && Number(bodyFatPct) >= 3 && Number(bodyFatPct) <= 60
        ? Number(Number(bodyFatPct).toFixed(1))
        : user.metrics.bodyFatPct;
    const safeProtein =
      Number.isFinite(Number(proteinTarget)) && Number(proteinTarget) >= 30
        ? Math.round(Number(proteinTarget))
        : user.proteinTarget;
    const safeCalories =
      Number.isFinite(Number(calorieTarget)) && Number(calorieTarget) >= 800
        ? Math.round(Number(calorieTarget))
        : user.calorieTarget;
    const safeCarbs =
      Number.isFinite(Number(carbsTarget)) && Number(carbsTarget) >= 20
        ? Math.round(Number(carbsTarget))
        : user.carbsTarget;
    const safeFat =
      Number.isFinite(Number(fatTarget)) && Number(fatTarget) >= 15
        ? Math.round(Number(fatTarget))
        : user.fatTarget;

    const currentNickname =
      (activeUserId === 'userB' ? nicknameB : nicknameA).trim().slice(0, 16) || user.label;

    setSaving(true);
    try {
      await onSaveProfile(activeUserId, {
        displayName: currentNickname,
        metrics: {
          weightKg: safeWeight,
          heightCm: safeHeight,
          age,
          bodyFatPct: safeBodyFat,
          bodyType,
          goal,
          routineName: routineName.trim() || 'Custom Routine',
          daysPerWeek,
          weeklySchedule,
          notes: notes.trim(),
        },
        proteinTarget: safeProtein,
        calorieTarget: safeCalories,
        carbsTarget: safeCarbs,
        fatTarget: safeFat,
      });

      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2600);
    } catch (err) {
      setSaveError(
        err instanceof Error && err.message
          ? err.message
          : 'Failed to save profile changes. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCreateExercise = () => {
    const trimmed = newExName.trim();
    if (trimmed.length < 2) return;
    onAddCustomExercise(trimmed, newExMuscle, newExBodyweight);
    setNewExName('');
    setNewExBodyweight(false);
  };

  return (
    <div className="w-full flex flex-col gap-7">
      {/* Page Title & Active User Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[34px] leading-[40px] font-semibold tracking-[-0.025em] text-[var(--text-primary)]">
            Profile
          </h1>
          <p className="text-[15px] leading-[22px] font-normal text-[var(--text-secondary)] mt-1">
            Body stats, nutrition targets, training split, and appearance.
          </p>
        </div>

        <SegmentedControl
          options={userOptions}
          value={activeUserId}
          onChange={onSelectUser}
          ariaLabel="Select athlete profile to edit"
        />
      </div>

      {/* Athlete Nicknames Inset Group */}
      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-[13px] font-medium text-[var(--text-secondary)] uppercase tracking-[0.04em]">
          Nicknames
        </h2>
        <div className="rounded-[20px] bg-[var(--surface-1)] divide-y divide-[var(--separator)]">
          <label
            htmlFor="nickname-userA"
            className="px-4 min-h-[52px] flex items-center justify-between gap-4"
          >
            <span className="inline-flex items-center gap-2 text-[15px] font-normal text-[var(--text-primary)] shrink-0">
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
              <span>User A</span>
            </span>
            <input
              id="nickname-userA"
              type="text"
              maxLength={16}
              disabled={!canEditUserA}
              value={nicknameA}
              onChange={(e) => {
                setNicknameA(e.target.value);
                if (e.target.value.trim()) {
                  onRenameUser('userA', e.target.value);
                }
              }}
              onBlur={() => {
                const cleaned = nicknameA.trim() || 'User A';
                setNicknameA(cleaned);
                onRenameUser('userA', cleaned);
              }}
              placeholder="User A"
              className="flex-1 min-w-0 min-h-[44px] bg-transparent text-right text-[15px] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] disabled:opacity-60 focus:outline-none"
            />
          </label>

          <label
            htmlFor="nickname-userB"
            className="px-4 min-h-[52px] flex items-center justify-between gap-4"
          >
            <span className="inline-flex items-center gap-2 text-[15px] font-normal text-[var(--text-primary)] shrink-0">
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-red)]" aria-hidden="true" />
              <span>User B</span>
            </span>
            <input
              id="nickname-userB"
              type="text"
              maxLength={16}
              disabled={!canEditUserB}
              value={nicknameB}
              onChange={(e) => {
                setNicknameB(e.target.value);
                if (e.target.value.trim()) {
                  onRenameUser('userB', e.target.value);
                }
              }}
              onBlur={() => {
                const cleaned = nicknameB.trim() || 'User B';
                setNicknameB(cleaned);
                onRenameUser('userB', cleaned);
              }}
              placeholder="User B"
              className="flex-1 min-w-0 min-h-[44px] bg-transparent text-right text-[15px] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] disabled:opacity-60 focus:outline-none"
            />
          </label>
        </div>
      </section>

      {/* Appearance Inset Group */}
      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-[13px] font-medium text-[var(--text-secondary)] uppercase tracking-[0.04em]">
          Appearance
        </h2>
        <div className="rounded-[20px] bg-[var(--surface-1)] divide-y divide-[var(--separator)]">
          <div className="px-4 py-3 min-h-[56px] flex flex-wrap items-center justify-between gap-3">
            <span className="text-[15px] font-normal text-[var(--text-primary)]">Theme</span>
            <SegmentedControl
              options={THEME_OPTIONS}
              value={themePreference}
              onChange={onThemeChange}
              ariaLabel="Color appearance"
              size="compact"
            />
          </div>
        </div>
      </section>

      {/* Main Profile Settings Form */}
      <form onSubmit={handleSave} className="flex flex-col gap-7">
        {/* Body Biometrics */}
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-[13px] font-medium text-[var(--text-secondary)] uppercase tracking-[0.04em]">
            Body Biometrics
          </h2>
          <div className="rounded-[20px] bg-[var(--surface-1)] divide-y divide-[var(--separator)]">
            <label
              htmlFor="metric-weight"
              className="px-4 min-h-[52px] flex items-center justify-between gap-4"
            >
              <span className="text-[15px] font-normal text-[var(--text-primary)]">Weight</span>
              <div className="flex items-center gap-1.5">
                <input
                  id="metric-weight"
                  type="number"
                  step="0.1"
                  min={25}
                  max={250}
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-24 min-h-[44px] text-right bg-transparent text-[15px] font-normal text-[var(--text-primary)] tabular-nums focus:outline-none"
                />
                <span className="text-[12px] text-[var(--text-secondary)] w-7">kg</span>
              </div>
            </label>

            <label
              htmlFor="metric-height"
              className="px-4 min-h-[52px] flex items-center justify-between gap-4"
            >
              <span className="text-[15px] font-normal text-[var(--text-primary)]">Height</span>
              <div className="flex items-center gap-1.5">
                <input
                  id="metric-height"
                  type="number"
                  min={100}
                  max={250}
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="w-24 min-h-[44px] text-right bg-transparent text-[15px] font-normal text-[var(--text-primary)] tabular-nums focus:outline-none"
                />
                <span className="text-[12px] text-[var(--text-secondary)] w-7">cm</span>
              </div>
            </label>

            <div className="px-4 min-h-[52px] flex items-center justify-between gap-4">
              <span className="text-[15px] font-normal text-[var(--text-primary)]">BMI</span>
              <span className="text-[15px] font-normal text-[var(--text-secondary)] tabular-nums">
                {bmi}
                {bmiCategory ? ` · ${bmiCategory}` : ''}
              </span>
            </div>

            <div className="px-4 py-2 min-h-[56px] flex items-center justify-between gap-4">
              <span className="text-[15px] font-normal text-[var(--text-primary)]">Age</span>
              <Stepper
                value={age}
                onChange={setAge}
                min={13}
                max={99}
                step={1}
                unit="yrs"
                ariaLabel="Age"
              />
            </div>

            <label
              htmlFor="metric-bf"
              className="px-4 min-h-[52px] flex items-center justify-between gap-4"
            >
              <span className="text-[15px] font-normal text-[var(--text-primary)]">Body Fat</span>
              <div className="flex items-center gap-1.5">
                <input
                  id="metric-bf"
                  type="number"
                  step="0.1"
                  min={3}
                  max={60}
                  value={bodyFatPct}
                  onChange={(e) => setBodyFatPct(e.target.value)}
                  className="w-24 min-h-[44px] text-right bg-transparent text-[15px] font-normal text-[var(--text-primary)] tabular-nums focus:outline-none"
                />
                <span className="text-[12px] text-[var(--text-secondary)] w-7">%</span>
              </div>
            </label>

            <div className="px-4 py-3 min-h-[56px] flex flex-wrap items-center justify-between gap-3">
              <span className="text-[15px] font-normal text-[var(--text-primary)]">
                Body Type
              </span>
              <SegmentedControl
                options={BODY_TYPE_OPTIONS}
                value={bodyType}
                onChange={setBodyType}
                ariaLabel="Silhouette body type"
                size="compact"
              />
            </div>

            <label
              htmlFor="metric-goal"
              className="px-4 min-h-[52px] flex items-center justify-between gap-4"
            >
              <span className="text-[15px] font-normal text-[var(--text-primary)]">
                Training Goal
              </span>
              <select
                id="metric-goal"
                value={goal}
                onChange={(e) => setGoal(e.target.value as TrainingGoal)}
                className="min-h-[44px] bg-transparent text-right text-[15px] font-medium text-[var(--accent)] cursor-pointer focus:outline-none"
              >
                {TRAINING_GOALS.map((g) => (
                  <option key={g} value={g} className="bg-[var(--surface-1)] text-[var(--text-primary)]">
                    {g}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        {/* Daily Nutrition Targets */}
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-[13px] font-medium text-[var(--text-secondary)] uppercase tracking-[0.04em]">
            Daily Nutrition Targets
          </h2>
          <div className="rounded-[20px] bg-[var(--surface-1)] divide-y divide-[var(--separator)]">
            <label
              htmlFor="metric-protein"
              className="px-4 min-h-[52px] flex items-center justify-between gap-4"
            >
              <span className="inline-flex items-center gap-2 text-[15px] font-normal text-[var(--text-primary)]">
                <span className="w-2 h-2 rounded-full bg-[var(--c-protein)]" aria-hidden="true" />
                Protein
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  id="metric-protein"
                  type="number"
                  min={30}
                  max={450}
                  value={proteinTarget}
                  onChange={(e) => setProteinTarget(e.target.value)}
                  className="w-24 min-h-[44px] text-right bg-transparent text-[15px] font-normal text-[var(--text-primary)] tabular-nums focus:outline-none"
                />
                <span className="text-[12px] text-[var(--text-secondary)] w-9">g</span>
              </div>
            </label>

            <label
              htmlFor="metric-calories"
              className="px-4 min-h-[52px] flex items-center justify-between gap-4"
            >
              <span className="inline-flex items-center gap-2 text-[15px] font-normal text-[var(--text-primary)]">
                <span className="w-2 h-2 rounded-full bg-[var(--c-calories)]" aria-hidden="true" />
                Calories
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  id="metric-calories"
                  type="number"
                  min={800}
                  max={7000}
                  value={calorieTarget}
                  onChange={(e) => setCalorieTarget(e.target.value)}
                  className="w-24 min-h-[44px] text-right bg-transparent text-[15px] font-normal text-[var(--text-primary)] tabular-nums focus:outline-none"
                />
                <span className="text-[12px] text-[var(--text-secondary)] w-9">kcal</span>
              </div>
            </label>

            <label
              htmlFor="metric-carbs"
              className="px-4 min-h-[52px] flex items-center justify-between gap-4"
            >
              <span className="inline-flex items-center gap-2 text-[15px] font-normal text-[var(--text-primary)]">
                <span className="w-2 h-2 rounded-full bg-[var(--c-carbs)]" aria-hidden="true" />
                Carbs
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  id="metric-carbs"
                  type="number"
                  min={20}
                  max={800}
                  value={carbsTarget}
                  onChange={(e) => setCarbsTarget(e.target.value)}
                  className="w-24 min-h-[44px] text-right bg-transparent text-[15px] font-normal text-[var(--text-primary)] tabular-nums focus:outline-none"
                />
                <span className="text-[12px] text-[var(--text-secondary)] w-9">g</span>
              </div>
            </label>

            <label
              htmlFor="metric-fat"
              className="px-4 min-h-[52px] flex items-center justify-between gap-4"
            >
              <span className="inline-flex items-center gap-2 text-[15px] font-normal text-[var(--text-primary)]">
                <span className="w-2 h-2 rounded-full bg-[var(--c-fat)]" aria-hidden="true" />
                Fat
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  id="metric-fat"
                  type="number"
                  min={15}
                  max={300}
                  value={fatTarget}
                  onChange={(e) => setFatTarget(e.target.value)}
                  className="w-24 min-h-[44px] text-right bg-transparent text-[15px] font-normal text-[var(--text-primary)] tabular-nums focus:outline-none"
                />
                <span className="text-[12px] text-[var(--text-secondary)] w-9">g</span>
              </div>
            </label>
          </div>
        </section>

        {/* Workout Routine & Weekly Split */}
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-[13px] font-medium text-[var(--text-secondary)] uppercase tracking-[0.04em]">
            Workout Routine
          </h2>
          <div className="rounded-[20px] bg-[var(--surface-1)] divide-y divide-[var(--separator)]">
            <label
              htmlFor="metric-preset"
              className="px-4 min-h-[52px] flex items-center justify-between gap-4"
            >
              <span className="text-[15px] font-normal text-[var(--text-primary)]">Preset</span>
              <select
                id="metric-preset"
                value={
                  ROUTINE_PRESETS.some((p) => p.name === routineName) ? routineName : ''
                }
                onChange={(e) => handlePresetChange(e.target.value)}
                className="min-h-[44px] bg-transparent text-right text-[15px] font-medium text-[var(--accent)] cursor-pointer focus:outline-none"
              >
                <option value="" className="bg-[var(--surface-1)] text-[var(--text-secondary)]">
                  Custom Split
                </option>
                {ROUTINE_PRESETS.map((preset) => (
                  <option
                    key={preset.name}
                    value={preset.name}
                    className="bg-[var(--surface-1)] text-[var(--text-primary)]"
                  >
                    {preset.name}
                  </option>
                ))}
              </select>
            </label>

            <label
              htmlFor="metric-routine"
              className="px-4 min-h-[52px] flex items-center justify-between gap-4"
            >
              <span className="text-[15px] font-normal text-[var(--text-primary)] shrink-0">
                Program Name
              </span>
              <input
                id="metric-routine"
                type="text"
                value={routineName}
                onChange={(e) => setRoutineName(e.target.value)}
                placeholder="Push / Pull / Legs"
                className="flex-1 min-w-0 min-h-[44px] bg-transparent text-right text-[15px] font-normal text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
              />
            </label>

            <div className="px-4 py-2 min-h-[56px] flex items-center justify-between gap-4">
              <span className="text-[15px] font-normal text-[var(--text-primary)]">
                Days / Week
              </span>
              <Stepper
                value={daysPerWeek}
                onChange={setDaysPerWeek}
                min={1}
                max={7}
                step={1}
                ariaLabel="Training days per week"
              />
            </div>

            {DAYS_OF_WEEK.map((day) => {
              const val = weeklySchedule[day] ?? 'Rest';
              return (
                <label
                  key={day}
                  className="px-4 min-h-[48px] flex items-center justify-between gap-4"
                >
                  <span className="text-[13px] font-medium text-[var(--text-secondary)] w-10 shrink-0">
                    {day}
                  </span>
                  <input
                    type="text"
                    aria-label={`${day} workout focus`}
                    value={val}
                    onChange={(e) =>
                      setWeeklySchedule((prev) => ({
                        ...prev,
                        [day]: e.target.value,
                      }))
                    }
                    placeholder="Rest"
                    className="flex-1 min-w-0 min-h-[44px] bg-transparent text-right text-[15px] font-normal text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
                  />
                </label>
              );
            })}

            <div className="px-4 py-3 flex flex-col gap-1.5">
              <label
                htmlFor="metric-notes"
                className="text-[13px] font-medium text-[var(--text-secondary)]"
              >
                Notes
              </label>
              <textarea
                id="metric-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Injuries, weak points, PR targets..."
                className="w-full bg-transparent text-[15px] font-normal text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] resize-none focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* Single Filled Primary Button */}
        <div className="flex flex-col gap-2">
          {saveError && (
            <div
              role="alert"
              className="rounded-[12px] bg-[var(--accent-red)]/12 border border-[var(--accent-red)]/30 px-3.5 py-2.5 text-[13px] leading-[18px] text-[var(--accent-red)]"
            >
              {saveError}
            </div>
          )}
          <button
            type="submit"
            disabled={isReadOnlyProfile || saving}
            className="pressable w-full min-h-[52px] px-5 rounded-[12px] bg-[var(--accent)] text-[var(--accent-on)] text-[17px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {savedNotice ? (
              <>
                <Check className="w-5 h-5" strokeWidth={2.2} />
                <span>Saved</span>
              </>
            ) : saving ? (
              <span>Saving...</span>
            ) : isReadOnlyProfile ? (
              <span>Read-Only (Sign in as {user.label} to edit)</span>
            ) : (
              <span>Save Profile Changes</span>
            )}
          </button>
        </div>
      </form>

      {/* Custom Exercise Library */}
      <section className="flex flex-col gap-2">
        <div className="px-1 flex items-center justify-between">
          <h2 className="text-[13px] font-medium text-[var(--text-secondary)] uppercase tracking-[0.04em]">
            Custom Exercise Library
          </h2>
          <span className="text-[13px] text-[var(--text-secondary)] tabular-nums">
            {customExercises.length} saved
          </span>
        </div>

        <div className="rounded-[20px] bg-[var(--surface-1)] divide-y divide-[var(--separator)]">
          <label
            htmlFor="custom-ex-name"
            className="px-4 min-h-[52px] flex items-center justify-between gap-4"
          >
            <span className="text-[15px] font-normal text-[var(--text-primary)] shrink-0">
              Exercise
            </span>
            <input
              id="custom-ex-name"
              type="text"
              value={newExName}
              onChange={(e) => setNewExName(e.target.value)}
              placeholder="e.g. Hack Squat, Cable Fly"
              className="flex-1 min-w-0 min-h-[44px] bg-transparent text-right text-[15px] font-normal text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
            />
          </label>

          <label
            htmlFor="custom-ex-muscle"
            className="px-4 min-h-[52px] flex items-center justify-between gap-4"
          >
            <span className="text-[15px] font-normal text-[var(--text-primary)]">
              Muscle Group
            </span>
            <select
              id="custom-ex-muscle"
              value={newExMuscle}
              onChange={(e) => setNewExMuscle(e.target.value as MuscleId)}
              className="min-h-[44px] bg-transparent text-right text-[15px] font-medium text-[var(--accent)] cursor-pointer focus:outline-none"
            >
              {MUSCLE_OPTIONS.map((m) => (
                <option key={m.id} value={m.id} className="bg-[var(--surface-1)] text-[var(--text-primary)]">
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          <div className="px-4 min-h-[52px] flex items-center justify-between gap-4">
            <span className="text-[15px] font-normal text-[var(--text-primary)]">Bodyweight</span>
            <IOSToggle
              checked={newExBodyweight}
              onChange={setNewExBodyweight}
              ariaLabel="Bodyweight exercise"
            />
          </div>

          <div className="p-3">
            <button
              type="button"
              onClick={handleCreateExercise}
              disabled={newExName.trim().length < 2}
              className="pressable w-full min-h-[48px] px-4 rounded-[12px] bg-[var(--surface-2)] text-[var(--text-primary)] text-[15px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-4 h-4" strokeWidth={2.2} />
              <span>Add Exercise to Library</span>
            </button>
          </div>
        </div>

        {customExercises.length > 0 && (
          <div className="rounded-[20px] bg-[var(--surface-1)] divide-y divide-[var(--separator)] mt-2">
            {customExercises.map((ex) => (
              <div
                key={ex.key}
                className="px-4 py-2 min-h-[52px] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[15px] font-medium text-[var(--text-primary)] truncate">
                    {ex.label}
                  </div>
                  <div className="text-[13px] text-[var(--text-secondary)] capitalize">
                    {ex.muscle}
                    {ex.isBodyweight ? ' · Bodyweight' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteCustomExercise(ex.key)}
                  aria-label={`Remove ${ex.label}`}
                  className="pressable min-w-[44px] min-h-[44px] rounded-[12px] text-[var(--text-secondary)] hover:text-[var(--accent-red)] inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={2} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {onSignOut && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-[13px] font-medium text-[var(--text-secondary)] uppercase tracking-[0.04em]">
            Account
          </h2>
          <div className="rounded-[20px] bg-[var(--surface-1)] p-3 flex items-center justify-between gap-3">
            <span className="px-1 text-[14px] text-[var(--text-secondary)]">
              Signed in as{' '}
              <span className="font-medium text-[var(--text-primary)]">
                {authenticatedUserId === 'userB' ? userB.label : userA.label}
              </span>
            </span>
            <button
              type="button"
              onClick={onSignOut}
              className="pressable min-h-[42px] px-4 rounded-[12px] bg-[var(--accent-red)]/12 border border-[var(--accent-red)]/25 text-[var(--accent-red)] text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0 hover:bg-[var(--accent-red)]/18"
            >
              <LogOut className="w-4 h-4" strokeWidth={2} />
              <span>Sign Out</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
