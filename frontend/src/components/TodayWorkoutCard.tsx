import React, { useMemo } from 'react';
import { Dumbbell } from 'lucide-react';
import { getExerciseShortLabel, toDateKey } from '../data/telemetry';
import type { WorkoutSessionRecord } from '../lib/api';
import type { ExerciseCatalogItem, ProfileMode, UserTelemetry } from '../types';

interface TodayWorkoutCardProps {
  profile: ProfileMode;
  userA: UserTelemetry;
  userB: UserTelemetry;
  sessionsA: WorkoutSessionRecord[];
  sessionsB: WorkoutSessionRecord[];
  customExercises: ExerciseCatalogItem[];
  selectedDate: string;
  onLogWorkout: () => void;
}

interface DayRow {
  key: string;
  exercise: string;
  sets: number;
  reps: number;
  weightLabel: string;
  muscle: string;
}

function buildDayRows(
  sessions: WorkoutSessionRecord[],
  date: string,
  exerciseLabels: Record<string, string>,
  customExercises: ExerciseCatalogItem[]
): DayRow[] {
  const rows: DayRow[] = [];
  for (const session of sessions) {
    if (session.session_date !== date) continue;
    const first = session.sets[0];
    if (!first) continue;
    const w = Number(first.weight_kg) || 0;
    const bw = first.is_bodyweight ? true : w === 0;
    rows.push({
      key: session.session_id,
      exercise: getExerciseShortLabel(first.exercise_id, exerciseLabels, customExercises),
      sets: session.set_count,
      reps: first.reps,
      weightLabel: bw ? 'BW' : `${w}kg`,
      muscle: String(first.muscle_group || ''),
    });
  }
  return rows;
}

const DayTable: React.FC<{ rows: DayRow[] }> = ({ rows }) => (
  <div className="rounded-[20px] bg-[var(--surface-2)]/60 overflow-hidden">
    <table className="w-full text-left border-collapse">
      <thead>
        <tr className="border-b border-[var(--separator)]">
          <th
            scope="col"
            className="px-4 py-2.5 text-[12px] font-medium text-[var(--text-secondary)]"
          >
            Exercise
          </th>
          <th
            scope="col"
            className="px-2 py-2.5 text-right text-[12px] font-medium text-[var(--text-secondary)]"
          >
            Set
          </th>
          <th
            scope="col"
            className="px-2 py-2.5 text-right text-[12px] font-medium text-[var(--text-secondary)]"
          >
            Rep
          </th>
          <th
            scope="col"
            className="px-2 py-2.5 text-right text-[12px] font-medium text-[var(--text-secondary)]"
          >
            Weight
          </th>
          <th
            scope="col"
            className="px-4 py-2.5 text-right text-[12px] font-medium text-[var(--text-secondary)]"
          >
            Muscle
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-[var(--separator)]">
        {rows.map((row) => (
          <tr key={row.key}>
            <td className="px-4 py-2.5 text-[14px] font-medium text-[var(--text-primary)] truncate max-w-[140px]">
              {row.exercise}
            </td>
            <td className="px-2 py-2.5 text-right font-mono text-[14px] tabular-nums text-[var(--text-primary)]">
              {row.sets}
            </td>
            <td className="px-2 py-2.5 text-right font-mono text-[14px] tabular-nums text-[var(--text-primary)]">
              {row.reps}
            </td>
            <td className="px-2 py-2.5 text-right font-mono text-[14px] tabular-nums text-[var(--text-primary)]">
              {row.weightLabel}
            </td>
            <td className="px-4 py-2.5 text-right text-[13px] capitalize text-[var(--text-secondary)]">
              {row.muscle}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const UserDayBlock: React.FC<{
  label: string;
  rows: DayRow[];
  selectedDate: string;
  isToday: boolean;
  onLogWorkout: () => void;
}> = ({ label, rows, selectedDate, isToday, onLogWorkout }) => {
  const totalSets = rows.reduce((sum, r) => sum + r.sets, 0);
  return (
    <div className="flex flex-col gap-2">
      <span className="px-1 text-[13px] font-medium text-[var(--text-secondary)]">
        {label} · {rows.length} {rows.length === 1 ? 'exercise' : 'exercises'} · {totalSets}{' '}
        {totalSets === 1 ? 'set' : 'sets'}
      </span>
      {rows.length > 0 ? (
        <DayTable rows={rows} />
      ) : (
        <div className="rounded-[20px] bg-[var(--surface-2)]/60 px-4 py-5 flex flex-col items-start gap-3">
          <p className="text-[14px] font-normal text-[var(--text-secondary)]">
            No workout logged{isToday ? ' today' : ` on ${selectedDate}`} yet.
          </p>
          <button
            type="button"
            onClick={onLogWorkout}
            className="pressable min-h-[44px] px-4 rounded-[12px] bg-[var(--accent)] text-[var(--accent-on)] text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Dumbbell className="w-4 h-4" strokeWidth={2.1} aria-hidden="true" />
            <span>Log Workout</span>
          </button>
        </div>
      )}
    </div>
  );
};

export const TodayWorkoutCard: React.FC<TodayWorkoutCardProps> = ({
  profile,
  userA,
  userB,
  sessionsA,
  sessionsB,
  customExercises,
  selectedDate,
  onLogWorkout,
}) => {
  const isToday = selectedDate === toDateKey(new Date());
  const title = isToday ? "Today's Workout" : `Workout · ${selectedDate}`;

  const rowsA = useMemo(
    () => buildDayRows(sessionsA, selectedDate, userA.exerciseLabels, customExercises),
    [sessionsA, selectedDate, userA.exerciseLabels, customExercises]
  );
  const rowsB = useMemo(
    () => buildDayRows(sessionsB, selectedDate, userB.exerciseLabels, customExercises),
    [sessionsB, selectedDate, userB.exerciseLabels, customExercises]
  );

  return (
    <section className="w-full rounded-[22px] p-5 flex flex-col gap-5 bg-[var(--surface-1)] border border-[var(--separator)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[22px] leading-[28px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            {title}
          </h2>
          <p className="text-[13px] text-[var(--text-secondary)] tabular-nums">
            {profile === 'compare' ? (
              <>
                {userA.label} &amp; {userB.label} · {selectedDate}
              </>
            ) : profile === 'userB' ? (
              <>
                {userB.label} · {selectedDate}
              </>
            ) : (
              <>
                {userA.label} · {selectedDate}
              </>
            )}
          </p>
        </div>
      </div>

      {profile === 'compare' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <UserDayBlock
            label={userA.label}
            rows={rowsA}
            selectedDate={selectedDate}
            isToday={isToday}
            onLogWorkout={onLogWorkout}
          />
          <UserDayBlock
            label={userB.label}
            rows={rowsB}
            selectedDate={selectedDate}
            isToday={isToday}
            onLogWorkout={onLogWorkout}
          />
        </div>
      ) : profile === 'userB' ? (
        <UserDayBlock
          label={userB.label}
          rows={rowsB}
          selectedDate={selectedDate}
          isToday={isToday}
          onLogWorkout={onLogWorkout}
        />
      ) : (
        <UserDayBlock
          label={userA.label}
          rows={rowsA}
          selectedDate={selectedDate}
          isToday={isToday}
          onLogWorkout={onLogWorkout}
        />
      )}
    </section>
  );
};
