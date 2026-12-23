import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import {
  EXERCISE_CATALOG,
  getExerciseFullLabel,
  getExerciseShortLabel,
  normalizeExerciseKey,
  shiftIsoDate,
} from '../data/telemetry';
import { getWorkouts, type WorkoutSessionRecord } from '../lib/api';
import type {
  ExerciseCatalogItem,
  ExerciseKey,
  MuscleId,
  ProfileMode,
  UserId,
  UserTelemetry,
} from '../types';
import { BottomSheet, IOSToggle, Stepper } from './AppleControls';
import { SegmentedControl } from './SegmentedControl';

interface LogWorkoutModalProps {
  open: boolean;
  onClose: () => void;
  profile: ProfileMode;
  selectedDate: string;
  todayDate: string;
  initialUser: UserId;
  initialExercise: ExerciseKey;
  initialMuscle?: MuscleId | null;
  users: UserTelemetry[];
  customExercises: ExerciseCatalogItem[];
  backendUserIds: Record<UserId, string>;
  onAddCustomExercise: (name: string, muscle: MuscleId, isBodyweight: boolean) => ExerciseCatalogItem;
  onLogWorkout: (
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
  ) => Promise<void>;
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

interface CompactRow {
  key: string;
  exercise: string;
  sets: number;
  reps: number;
  weightLabel: string;
  muscle: string;
}

function buildCompactRows(sessions: WorkoutSessionRecord[]): CompactRow[] {
  const rows: CompactRow[] = [];
  for (const session of sessions) {
    // One compact row per session (each submit logs one exercise x N sets).
    const first = session.sets[0];
    if (!first) continue;
    const label = getExerciseShortLabel(first.exercise_id, {}, []);
    const weightLabel =
      Number(first.weight_kg) === 0 || first.is_bodyweight ? 'BW' : `${first.weight_kg}kg`;
    rows.push({
      key: session.session_id,
      exercise: label,
      sets: session.set_count,
      reps: first.reps,
      weightLabel,
      muscle: first.muscle_group,
    });
  }
  return rows;
}

export const LogWorkoutModal: React.FC<LogWorkoutModalProps> = ({
  open,
  onClose,
  profile,
  selectedDate,
  todayDate,
  initialUser,
  initialExercise,
  initialMuscle,
  users,
  customExercises,
  backendUserIds,
  onAddCustomExercise,
  onLogWorkout,
}) => {
  const [targetUser, setTargetUser] = useState<UserId>(initialUser);
  const [sessionDate, setSessionDate] = useState(() => selectedDate || todayDate);
  const [exerciseInput, setExerciseInput] = useState('');
  const [muscle, setMuscle] = useState<MuscleId>('chest');
  const [isBodyweight, setIsBodyweight] = useState(false);
  const [weight, setWeight] = useState(40);
  const [reps, setReps] = useState(10);
  const [sets, setSets] = useState(4);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState('');
  const [confirmBanner, setConfirmBanner] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [dateSessions, setDateSessions] = useState<WorkoutSessionRecord[]>([]);
  const [isLoadingDate, setIsLoadingDate] = useState(false);
  const openRef = useRef(false);

  const activeUserObj = users.find((u) => u.id === targetUser) ?? users[0];

  const fullCatalog = useMemo(() => {
    const merged: ExerciseCatalogItem[] = [...customExercises, ...EXERCISE_CATALOG];
    const seen = new Set(merged.map((m) => m.key));
    Object.keys(activeUserObj.progression).forEach((k) => {
      if (!seen.has(k)) {
        const lastWorkout = activeUserObj.workouts.find((w) => w.exercise === k);
        merged.unshift({
          key: k,
          label: activeUserObj.exerciseLabels[k] || getExerciseFullLabel(k),
          shortLabel: activeUserObj.exerciseLabels[k] || getExerciseFullLabel(k),
          muscle: lastWorkout?.muscle ?? 'chest',
          isCustom: true,
        });
        seen.add(k);
      }
    });
    return merged;
  }, [customExercises, activeUserObj]);

  useEffect(() => {
    if (open && !openRef.current) {
      openRef.current = true;
      const candidateId = profile === 'compare' ? initialUser : profile;
      const userObj = users.find((u) => u.id === candidateId) ?? users[0];
      setTargetUser(userObj.id);
      setSessionDate(selectedDate || todayDate);

      const catalogItem = [...customExercises, ...EXERCISE_CATALOG].find(
        (c) => c.key === initialExercise
      );
      const resolvedLabel = getExerciseFullLabel(
        initialExercise,
        userObj.exerciseLabels,
        customExercises
      );
      setExerciseInput(resolvedLabel);
      setMuscle(initialMuscle ?? catalogItem?.muscle ?? 'chest');

      const pts = userObj.progression[initialExercise]?.session;
      const last = pts?.[pts.length - 1];
      if (last) {
        setIsBodyweight(last.w === 0);
        setWeight(last.w);
        setReps(last.r);
      } else if (catalogItem?.isBodyweight) {
        setIsBodyweight(true);
        setWeight(0);
        setReps(15);
      } else {
        setIsBodyweight(false);
        setWeight(40);
        setReps(10);
      }
      setSets(4);
      setShowSuggestions(false);
      setAddedFeedback('');
      setConfirmBanner('');
      setError('');
    }
    if (!open) {
      openRef.current = false;
    }
    // Do NOT depend on users/customExercises: saving to the library must not reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, profile]);

  // Fetch compact workout table scoped to sessionDate + targetUser.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const backendId = backendUserIds[targetUser];
    if (!backendId) {
      setDateSessions([]);
      return;
    }
    setIsLoadingDate(true);
    getWorkouts(backendId, { startDate: sessionDate, endDate: sessionDate })
      .then((sessions) => {
        if (!cancelled) setDateSessions(sessions);
      })
      .catch(() => {
        if (!cancelled) setDateSessions([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDate(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, targetUser, sessionDate, backendUserIds]);

  const trimmedQuery = exerciseInput.trim();

  const filteredSuggestions = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return fullCatalog;
    return fullCatalog.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.shortLabel.toLowerCase().includes(q) ||
        item.muscle.toLowerCase().includes(q)
    );
  }, [fullCatalog, trimmedQuery]);

  const hasExactMatch = useMemo(() => {
    if (!trimmedQuery) return true;
    const q = trimmedQuery.toLowerCase();
    return fullCatalog.some(
      (item) =>
        item.label.toLowerCase() === q ||
        item.shortLabel.toLowerCase() === q ||
        item.key === normalizeExerciseKey(trimmedQuery, customExercises)
    );
  }, [fullCatalog, trimmedQuery, customExercises]);

  const applyExerciseSelection = (item: ExerciseCatalogItem) => {
    setExerciseInput(item.label);
    setMuscle(item.muscle);
    setShowSuggestions(false);
    setAddedFeedback('');
    const pts = activeUserObj.progression[item.key]?.session;
    const last = pts?.[pts.length - 1];
    if (last) {
      setIsBodyweight(last.w === 0);
      setWeight(last.w);
      setReps(last.r);
    } else if (item.isBodyweight) {
      setIsBodyweight(true);
      setWeight(0);
      setReps(15);
    } else {
      setIsBodyweight(false);
      if (weight === 0) setWeight(40);
    }
  };

  const handleSaveNewToLibrary = () => {
    if (trimmedQuery.length < 2) return;
    const created = onAddCustomExercise(trimmedQuery, muscle, isBodyweight);
    setExerciseInput(created.label);
    setShowSuggestions(false);
    setAddedFeedback(`Saved "${created.label}" to library.`);
  };

  const effectiveWeight = isBodyweight || weight === 0 ? activeUserObj.metrics.weightKg : weight;
  const tonnageAdded = ((effectiveWeight * reps * sets) / 1000).toFixed(2);
  const compactRows = useMemo(() => buildCompactRows(dateSessions), [dateSessions]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmedQuery) {
      setError('Enter or select an exercise.');
      return;
    }

    const exerciseKey = normalizeExerciseKey(trimmedQuery, customExercises);
    const matched = fullCatalog.find((c) => c.key === exerciseKey);
    if (!matched) {
      onAddCustomExercise(trimmedQuery, muscle, isBodyweight);
    }

    setError('');
    setConfirmBanner('');
    setIsSubmitting(true);
    try {
      await onLogWorkout(targetUser, {
        exercise: exerciseKey,
        exerciseName: matched ? matched.shortLabel : trimmedQuery,
        muscle,
        weight: isBodyweight ? 0 : weight,
        reps,
        sets,
        session_date: sessionDate,
        isBodyweight,
      });
      const displayName = matched ? matched.label : trimmedQuery;
      const weightLabel = isBodyweight || weight === 0 ? 'BW' : `${weight}kg`;
      setConfirmBanner(`Logged ${displayName} ${sets}×${reps} @ ${weightLabel} on ${sessionDate}`);
      // Continuous logging: stay open, keep sessionDate + muscle, reset entry fields.
      setExerciseInput('');
      setReps(10);
      setSets(4);
      if (!isBodyweight && weight === 0) setWeight(40);
      // Refresh the compact table (non-fatal if it fails; the log already succeeded).
      try {
        const refreshed = await getWorkouts(backendUserIds[targetUser], {
          startDate: sessionDate,
          endDate: sessionDate,
        });
        setDateSessions(refreshed);
      } catch {
        // Ignore: table will refresh on next open.
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to log workout session.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Log Workout"
      subtitle={`Estimated volume +${tonnageAdded}t · stays open for back-to-back sets`}
      disableDismiss={isSubmitting}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {confirmBanner && (
          <div
            role="status"
            className="rounded-[14px] bg-[var(--accent-green)]/12 border border-[var(--accent-green)]/25 px-4 py-2.5 text-[14px] font-medium text-[var(--accent-green)]"
          >
            {confirmBanner}
          </div>
        )}
        {/* Grouped Inset List 1: Profile, Exercise, Muscle */}
        <div className="rounded-[20px] bg-[var(--surface-1)] divide-y divide-[var(--separator)]">
          <div className="min-h-[56px] px-4 py-2.5 flex items-center justify-between gap-4">
            <span className="text-[15px] font-medium text-[var(--text-primary)]">Profile</span>
            {users.length <= 3 ? (
              <SegmentedControl<UserId>
                ariaLabel="Workout profile"
                size="compact"
                value={activeUserObj.id}
                onChange={setTargetUser}
                options={users.map((u) => ({ value: u.id, label: u.label }))}
              />
            ) : (
              <select
                aria-label="Workout profile"
                value={activeUserObj.id}
                onChange={(e) => setTargetUser(e.target.value)}
                className="min-h-[44px] bg-transparent text-right text-[15px] font-medium text-[var(--accent)] cursor-pointer focus:outline-none"
              >
                {users.map((u) => (
                  <option
                    key={u.id}
                    value={u.id}
                    className="bg-[var(--surface-1)] text-[var(--text-primary)]"
                  >
                    {u.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="min-h-[52px] px-4 py-2 flex flex-wrap items-center justify-between gap-3">
            <label
              htmlFor="workout-session-date"
              className="text-[15px] font-medium text-[var(--text-primary)]"
            >
              Date
            </label>
            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              {(() => {
                const yesterdayDate = shiftIsoDate(todayDate, -1);
                return (
                  <>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => setSessionDate(todayDate)}
                      className={`pressable min-h-[30px] px-2.5 rounded-[8px] text-[12px] font-medium cursor-pointer transition-colors ${
                        sessionDate === todayDate
                          ? 'bg-[var(--accent)] text-[var(--accent-on)]'
                          : 'bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => setSessionDate(yesterdayDate)}
                      className={`pressable min-h-[30px] px-2.5 rounded-[8px] text-[12px] font-medium cursor-pointer transition-colors ${
                        sessionDate === yesterdayDate
                          ? 'bg-[var(--accent)] text-[var(--accent-on)]'
                          : 'bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Yesterday
                    </button>
                  </>
                );
              })()}
              <input
                id="workout-session-date"
                type="date"
                max={todayDate}
                disabled={isSubmitting}
                value={sessionDate}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val && val <= todayDate) {
                    setSessionDate(val);
                  }
                }}
                className="min-h-[40px] bg-transparent text-right text-[14px] font-mono text-[var(--accent)] font-medium focus:outline-none cursor-pointer"
              />
            </div>
          </div>

          <div className="px-4 py-3 relative">
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="workout-exercise-input"
                className="text-[13px] font-medium text-[var(--text-secondary)]"
              >
                Exercise
              </label>
              {!hasExactMatch && trimmedQuery.length >= 2 && (
                <button
                  type="button"
                  onClick={handleSaveNewToLibrary}
                  className="pressable text-[13px] font-medium text-[var(--accent)] cursor-pointer min-h-[32px] inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save to Library
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
              <input
                id="workout-exercise-input"
                type="text"
                autoComplete="off"
                value={exerciseInput}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
                onChange={(e) => {
                  const val = e.target.value;
                  setExerciseInput(val);
                  setShowSuggestions(true);
                  setAddedFeedback('');
                  const exact = fullCatalog.find(
                    (s) => s.label.toLowerCase() === val.trim().toLowerCase()
                  );
                  if (exact) setMuscle(exact.muscle);
                }}
                placeholder="Peck Decks, Weighted Squats, BW Squats..."
                className="w-full min-h-[44px] bg-transparent text-[17px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
              />
            </div>

            {showSuggestions && (
              <div className="mt-2 max-h-48 overflow-y-auto rounded-[12px] bg-[var(--surface-2)] divide-y divide-[var(--separator)]">
                {!hasExactMatch && trimmedQuery.length >= 2 && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleSaveNewToLibrary}
                    className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between text-left text-[var(--accent)] font-medium text-[14px] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Plus className="w-4 h-4" />
                      Add &ldquo;{trimmedQuery}&rdquo;
                    </span>
                    <span className="text-[13px] capitalize text-[var(--text-secondary)]">
                      {muscle}
                    </span>
                  </button>
                )}

                {filteredSuggestions.slice(0, 12).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyExerciseSelection(item)}
                    className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between text-left hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
                  >
                    <span className="text-[15px] text-[var(--text-primary)]">{item.label}</span>
                    <span className="text-[13px] text-[var(--text-secondary)] capitalize">
                      {item.muscle}
                      {item.isBodyweight ? ' · BW' : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {addedFeedback && (
              <p className="text-[13px] text-[var(--accent-green)] mt-1">{addedFeedback}</p>
            )}
          </div>

          <div className="min-h-[54px] px-4 py-2 flex items-center justify-between gap-4">
            <label
              htmlFor="workout-muscle"
              className="text-[15px] font-medium text-[var(--text-primary)]"
            >
              Muscle Group
            </label>
            <select
              id="workout-muscle"
              value={muscle}
              onChange={(e) => setMuscle(e.target.value as MuscleId)}
              className="min-h-[44px] bg-transparent text-[15px] text-[var(--accent)] font-medium text-right focus:outline-none cursor-pointer"
            >
              {MUSCLE_OPTIONS.map((m) => (
                <option key={m.id} value={m.id} className="bg-[var(--surface-1)] text-[var(--text-primary)]">
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Grouped Inset List 2: Weight / Reps / Sets Matrix with Native Steppers */}
        <div className="rounded-[20px] bg-[var(--surface-1)] overflow-hidden divide-y divide-[var(--separator)]">
          <div className="min-h-[54px] px-4 py-1.5 flex items-center justify-between gap-4">
            <span className="text-[15px] font-medium text-[var(--text-primary)]">
              Bodyweight Only
            </span>
            <IOSToggle
              checked={isBodyweight}
              onChange={(next) => {
                setIsBodyweight(next);
                if (next) setWeight(0);
                else if (weight === 0) setWeight(40);
              }}
              ariaLabel="Toggle bodyweight only"
            />
          </div>

          {!isBodyweight && (
            <div className="min-h-[56px] px-4 py-1.5 flex items-center justify-between gap-4">
              <span className="text-[15px] font-medium text-[var(--text-primary)]">Weight</span>
              <Stepper
                value={weight}
                onChange={setWeight}
                min={0}
                max={400}
                step={2.5}
                unit="kg"
                ariaLabel="weight in kilograms"
              />
            </div>
          )}

          <div className="min-h-[56px] px-4 py-1.5 flex items-center justify-between gap-4">
            <span className="text-[15px] font-medium text-[var(--text-primary)]">Reps</span>
            <Stepper value={reps} onChange={setReps} min={1} max={100} step={1} ariaLabel="reps" />
          </div>

          <div className="min-h-[56px] px-4 py-1.5 flex items-center justify-between gap-4">
            <span className="text-[15px] font-medium text-[var(--text-primary)]">Sets</span>
            <Stepper value={sets} onChange={setSets} min={1} max={20} step={1} ariaLabel="sets" />
          </div>
        </div>

        {/* Compact workout table: strictly Exercise | Set | Rep | Weight | Muscle */}
        <div className="flex flex-col gap-2">
          <span className="px-1 text-[13px] font-medium text-[var(--text-secondary)]">
            Logged on {sessionDate} ({compactRows.length}){isLoadingDate ? ' · loading…' : ''}
          </span>
          {compactRows.length > 0 ? (
            <div className="rounded-[20px] bg-[var(--surface-1)] overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--separator)]">
                    <th scope="col" className="px-4 py-2.5 text-[12px] font-medium text-[var(--text-secondary)]">Exercise</th>
                    <th scope="col" className="px-2 py-2.5 text-right text-[12px] font-medium text-[var(--text-secondary)]">Set</th>
                    <th scope="col" className="px-2 py-2.5 text-right text-[12px] font-medium text-[var(--text-secondary)]">Rep</th>
                    <th scope="col" className="px-2 py-2.5 text-right text-[12px] font-medium text-[var(--text-secondary)]">Weight</th>
                    <th scope="col" className="px-4 py-2.5 text-right text-[12px] font-medium text-[var(--text-secondary)]">Muscle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--separator)]">
                  {compactRows.map((row) => (
                    <tr key={row.key}>
                      <td className="px-4 py-2.5 text-[14px] text-[var(--text-primary)] truncate max-w-[140px]">{row.exercise}</td>
                      <td className="px-2 py-2.5 text-right font-mono text-[14px] tabular-nums text-[var(--text-primary)]">{row.sets}</td>
                      <td className="px-2 py-2.5 text-right font-mono text-[14px] tabular-nums text-[var(--text-primary)]">{row.reps}</td>
                      <td className="px-2 py-2.5 text-right font-mono text-[14px] tabular-nums text-[var(--text-primary)]">{row.weightLabel}</td>
                      <td className="px-4 py-2.5 text-right text-[13px] capitalize text-[var(--text-secondary)]">{row.muscle}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            !isLoadingDate && (
              <p className="px-1 text-[13px] text-[var(--text-secondary)]">
                No sets logged on {sessionDate} yet. Log your first exercise above.
              </p>
            )
          )}
        </div>

        {error && (
          <p className="text-[13px] text-[var(--accent-red)] px-1" role="alert">
            {error}
          </p>
        )}

        {/* Continuous logging: primary logs and stays open; Done closes. */}
        <div className="flex gap-2.5">
          <button
            type="submit"
            disabled={isSubmitting}
            className="pressable flex-1 min-h-[52px] rounded-[12px] bg-[var(--accent)] text-[var(--accent-on)] text-[17px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? 'Logging…' : 'Log Exercise (stay open)'}
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="pressable min-h-[52px] px-5 rounded-[12px] bg-[var(--surface-1)] text-[15px] font-semibold text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
          >
            Done
          </button>
        </div>
      </form>
    </BottomSheet>
  );
};
