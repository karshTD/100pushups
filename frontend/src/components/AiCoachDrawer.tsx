import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { getLaggingMuscles } from '../data/telemetry';
import { generateSummary, type CoachSummaryResponse } from '../lib/api';
import type { ProfileMode, UserId, UserTelemetry } from '../types';
import { BottomSheet } from './AppleControls';
import { SegmentedControl } from './SegmentedControl';

interface AiCoachDrawerProps {
  open: boolean;
  onClose: () => void;
  profile: ProfileMode;
  selectedDate: string;
  userA: UserTelemetry;
  userB: UserTelemetry;
  backendUserIds: Record<UserId, string>;
  hasCustomLogs: boolean;
  onResetDefaults: () => void;
}

interface ParsedMarkdownTable {
  headers: string[];
  rows: string[][];
}

function parseMarkdownTable(markdown: string): ParsedMarkdownTable | null {
  const lines = markdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('|') && line.endsWith('|'));

  if (lines.length < 3) return null;

  const parseRow = (line: string): string[] =>
    line
      .slice(1, -1)
      .split('|')
      .map((cell) => cell.trim());

  const headers = parseRow(lines[0]);
  const separator = parseRow(lines[1]);
  const isSeparator = separator.every((cell) => /^:?-{2,}:?$/.test(cell));
  if (!isSeparator || headers.length === 0) return null;

  const rows = lines
    .slice(2)
    .map(parseRow)
    .filter((row) => row.length === headers.length);

  return rows.length > 0 ? { headers, rows } : null;
}

export const AiCoachDrawer: React.FC<AiCoachDrawerProps> = ({
  open,
  onClose,
  profile,
  selectedDate,
  userA,
  userB,
  backendUserIds,
  hasCustomLogs,
  onResetDefaults,
}) => {
  const [summarySlot, setSummarySlot] = useState<UserId>(
    profile === 'userB' ? 'userB' : 'userA'
  );
  const [summary, setSummary] = useState<CoachSummaryResponse | null>(null);
  const [summaryOwner, setSummaryOwner] = useState<UserId | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const activeControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (profile === 'userA' || profile === 'userB') {
      setSummarySlot(profile);
    }
  }, [profile]);

  const fetchSummaryForSlot = useCallback(
    async (slot: UserId) => {
      activeControllerRef.current?.abort();
      const controller = new AbortController();
      activeControllerRef.current = controller;

      setIsLoading(true);
      setError('');
      setSummary((prev) => (summaryOwner === slot ? prev : null));
      try {
        const result = await generateSummary(
          backendUserIds[slot],
          selectedDate,
          controller.signal
        );
        if (controller.signal.aborted) return;
        setSummary(result);
        setSummaryOwner(slot);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setError(
          err instanceof Error ? err.message : 'Unable to load AI Coach summary.'
        );
      } finally {
        if (activeControllerRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [backendUserIds, selectedDate, summaryOwner]
  );

  useEffect(() => {
    if (!open) {
      activeControllerRef.current?.abort();
      return;
    }
    void fetchSummaryForSlot(summarySlot);
    return () => {
      activeControllerRef.current?.abort();
    };
  }, [open, summarySlot, fetchSummaryForSlot]);

  const activeSummaryUser = summarySlot === 'userB' ? userB : userA;
  const visibleSummary = summaryOwner === summarySlot ? summary : null;
  const parsedTable = useMemo(
    () =>
      visibleSummary?.markdown_table
        ? parseMarkdownTable(visibleSummary.markdown_table)
        : null,
    [visibleSummary?.markdown_table]
  );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Training Notes"
      subtitle={
        profile === 'compare'
          ? `Side-by-side telemetry & AI summary (${activeSummaryUser.label})`
          : `${activeSummaryUser.label} · ${activeSummaryUser.metrics.routineName}`
      }
    >
      <div className="flex flex-col gap-5">
        {/* AI Coach Summary Section */}
        <div className="flex flex-col gap-2">
          <div className="px-1 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                AI Coach Summary
              </span>
              {visibleSummary?.fallback && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--surface-2)] text-[11px] font-medium text-[var(--text-secondary)]">
                  Deterministic offline summary
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => void fetchSummaryForSlot(summarySlot)}
              className="pressable min-h-[32px] px-2.5 rounded-[9px] bg-[var(--surface-1)] text-[13px] font-medium text-[var(--accent)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
                strokeWidth={2}
              />
              <span>Refresh Summary</span>
            </button>
          </div>

          {profile === 'compare' && (
            <div className="px-1">
              <SegmentedControl<UserId>
                ariaLabel="Select athlete for AI Coach summary"
                size="compact"
                fullWidth
                value={summarySlot}
                onChange={setSummarySlot}
                options={[
                  { value: 'userA', label: userA.label },
                  { value: 'userB', label: userB.label },
                ]}
              />
            </div>
          )}

          {error && (
            <p className="text-[13px] text-[var(--accent-red)] px-1" role="alert">
              {error}
            </p>
          )}

          {isLoading && !visibleSummary ? (
            <div className="rounded-[20px] bg-[var(--surface-1)] px-4 py-5 text-[14px] text-[var(--text-secondary)]">
              Generating telemetry summary for {activeSummaryUser.label}...
            </div>
          ) : visibleSummary ? (
            <div className="flex flex-col gap-3">
              {parsedTable ? (
                <div className="rounded-[20px] bg-[var(--surface-1)] overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--separator)]">
                        {parsedTable.headers.map((header, idx) => (
                          <th
                            key={header}
                            scope="col"
                            className={`px-4 py-3 text-[13px] font-medium text-[var(--text-secondary)] ${
                              idx === parsedTable.headers.length - 1 ? 'text-right' : ''
                            }`}
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--separator)]">
                      {parsedTable.rows.map((row, rowIdx) => (
                        <tr key={rowIdx}>
                          {row.map((cell, cellIdx) => (
                            <td
                              key={cellIdx}
                              className={`px-4 py-3 text-[14px] ${
                                cellIdx === 0
                                  ? 'font-normal text-[var(--text-secondary)]'
                                  : 'text-right font-mono font-medium tabular-nums text-[var(--text-primary)]'
                              }`}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <pre className="rounded-[20px] bg-[var(--surface-1)] p-4 text-[13px] font-mono text-[var(--text-primary)] whitespace-pre-wrap overflow-x-auto">
                  {visibleSummary.markdown_table}
                </pre>
              )}

              {visibleSummary.coaching_bullets.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="px-1 text-[13px] font-medium text-[var(--text-secondary)]">
                    Recommendations
                  </span>
                  <ul className="rounded-[20px] bg-[var(--surface-1)] divide-y divide-[var(--separator)]">
                    {visibleSummary.coaching_bullets.map((bullet, idx) => (
                      <li
                        key={idx}
                        className="px-4 py-3.5 text-[15px] leading-[22px] font-normal text-[var(--text-primary)]"
                      >
                        {bullet}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Grouped Inset Table: Live A/B Snapshot */}
        <div className="flex flex-col gap-2">
          <span className="px-1 text-[13px] font-medium text-[var(--text-secondary)]">
            A/B Comparison
          </span>
          <div className="rounded-[20px] bg-[var(--surface-1)] overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--separator)]">
                  <th
                    scope="col"
                    className="px-4 py-3 text-[13px] font-medium text-[var(--text-secondary)]"
                  >
                    Metric
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-right text-[13px] font-medium text-[var(--accent)]"
                  >
                    {userA.label}
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-right text-[13px] font-medium text-[var(--accent-red)]"
                  >
                    {userB.label}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--separator)]">
                <tr>
                  <td className="px-4 py-3 text-[15px] font-normal text-[var(--text-secondary)]">
                    Weekly Volume
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[15px] font-medium tabular-nums text-[var(--text-primary)]">
                    {userA.volumeTons.toFixed(1)}t
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[15px] font-medium tabular-nums text-[var(--text-primary)]">
                    {userB.volumeTons.toFixed(1)}t
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 text-[15px] font-normal text-[var(--text-secondary)]">
                    Streak
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[15px] font-medium tabular-nums text-[var(--text-primary)]">
                    {userA.streakDays}d
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[15px] font-medium tabular-nums text-[var(--text-primary)]">
                    {userB.streakDays}d
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 text-[15px] font-normal text-[var(--text-secondary)]">
                    Untrained (0x)
                  </td>
                  <td className="px-4 py-3 text-right text-[13px] font-normal text-[var(--text-primary)]">
                    {getLaggingMuscles(userA)}
                  </td>
                  <td className="px-4 py-3 text-right text-[13px] font-normal text-[var(--text-primary)]">
                    {getLaggingMuscles(userB)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 text-[15px] font-normal text-[var(--text-secondary)]">
                    Protein
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[15px] font-medium tabular-nums text-[var(--accent-green)]">
                    {userA.proteinHit}g
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono text-[15px] font-medium tabular-nums ${
                      userB.proteinHit >= userB.proteinTarget
                        ? 'text-[var(--accent-green)]'
                        : 'text-[var(--accent-orange)]'
                    }`}
                  >
                    {userB.proteinHit}g
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {hasCustomLogs && (
          <button
            type="button"
            onClick={() => {
              onResetDefaults();
            }}
            title="Clears only the local custom exercise library. Backend meals, workouts, and profiles are kept."
            className="pressable w-full min-h-[50px] px-4 rounded-[12px] bg-[var(--surface-1)] text-[var(--accent-red)] text-[15px] font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" strokeWidth={2} />
            <span>Reset custom library (local only, keeps backend data)</span>
          </button>
        )}
      </div>
    </BottomSheet>
  );
};
