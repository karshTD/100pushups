import React, { useEffect, useRef, useState } from 'react';
import { Globe, Loader2, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { shiftIsoDate } from '../data/telemetry';
import {
  getMeals,
  lookupFoodOnWeb,
  parseMealText,
  registerCustomFood,
  searchFoods,
  type FoodCatalogItem,
  type LoggedMealResponse,
  type ParsedMealCandidate,
} from '../lib/api';
import type { ProfileMode, UserId, UserTelemetry } from '../types';
import { BottomSheet } from './AppleControls';
import { SegmentedControl } from './SegmentedControl';

interface LogMealModalProps {
  open: boolean;
  onClose: () => void;
  profile: ProfileMode;
  selectedDate: string;
  todayDate: string;
  userA: UserTelemetry;
  userB: UserTelemetry;
  backendUserIds: Record<UserId, string>;
  onLogMeal: (
    userId: UserId,
    payload: { food_id: string; quantity: number; logged_date: string; unit?: string }
  ) => Promise<LoggedMealResponse>;
  onDeleteMeal: (userId: UserId, mealId: string) => Promise<void>;
}

const BASE_UNIT_OPTIONS = ['g', 'ml', 'piece', 'serving'] as const;

interface WebLookupDraft {
  food_name: string;
  base_amount: string;
  base_unit: 'g' | 'ml' | 'piece' | 'serving';
  calories: string;
  protein_g: string;
  carbs_g: string;
  fat_g: string;
  preparation_note: string;
}

export const LogMealModal: React.FC<LogMealModalProps> = ({
  open,
  onClose,
  profile,
  selectedDate,
  todayDate,
  userA,
  userB,
  backendUserIds,
  onLogMeal,
  onDeleteMeal,
}) => {
  const [targetUser, setTargetUser] = useState<UserId>(profile === 'userB' ? 'userB' : 'userA');
  const [mealQuery, setMealQuery] = useState('');
  const [loggedDate, setLoggedDate] = useState(() => selectedDate);

  const [searchResults, setSearchResults] = useState<FoodCatalogItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [parsedItems, setParsedItems] = useState<ParsedMealCandidate[]>([]);
  const [parseMessage, setParseMessage] = useState('');

  const [selectedFood, setSelectedFood] = useState<FoodCatalogItem | null>(null);
  const [quantityInput, setQuantityInput] = useState('100');

  const [customFormOpen, setCustomFormOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUnit, setCustomUnit] = useState<string>('g');
  const [customBaseAmount, setCustomBaseAmount] = useState('100');
  const [customCalories, setCustomCalories] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('0');
  const [customFat, setCustomFat] = useState('0');
  const [isRegisteringCustom, setIsRegisteringCustom] = useState(false);

  const [isLookingUpWeb, setIsLookingUpWeb] = useState(false);
  const [isSavingLookup, setIsSavingLookup] = useState(false);
  const [webLookupDraft, setWebLookupDraft] = useState<WebLookupDraft | null>(null);

  const [lastAdded, setLastAdded] = useState<LoggedMealResponse | null>(null);
  const [error, setError] = useState('');

  const [dateMeals, setDateMeals] = useState<LoggedMealResponse[] | null>(null);
  const [isLoadingDateMeals, setIsLoadingDateMeals] = useState(false);
  const openRef = useRef(false);

  useEffect(() => {
    if (open && !openRef.current) {
      // Initialize once per open; background selectedDate changes must not
      // wipe in-progress AI candidates or the chosen loggedDate.
      openRef.current = true;
      setTargetUser(profile === 'userB' ? 'userB' : 'userA');
      setLoggedDate(selectedDate || todayDate);
      setError('');
      setLastAdded(null);
      setParsedItems([]);
      setParseMessage('');
      setCustomFormOpen(false);
      setWebLookupDraft(null);
      setIsLookingUpWeb(false);
      setIsSavingLookup(false);
    }
    if (!open) {
      openRef.current = false;
    }
    // Intentionally omit selectedDate: changing the global date while the
    // modal is open must not reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, profile]);

  // Fetch meals scoped to loggedDate (not the parent selectedDate) so totals
  // and the list always describe the date actually being logged to.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const backendId = backendUserIds[targetUser];
    if (!backendId) {
      setDateMeals(null);
      return;
    }
    setIsLoadingDateMeals(true);
    getMeals(backendId, { targetDate: loggedDate })
      .then((meals) => {
        if (!cancelled) setDateMeals(meals);
      })
      .catch(() => {
        if (!cancelled) setDateMeals(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDateMeals(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, targetUser, loggedDate, backendUserIds]);

  useEffect(() => {
    if (!open) return;
    const trimmed = mealQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const items = await searchFoods(trimmed, 8);
        if (!cancelled) {
          setSearchResults(items);
        }
      } catch {
        if (!cancelled) {
          setSearchResults([]);
        }
      } finally {
        if (!cancelled) {
          setIsSearching(false);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, mealQuery]);

  const activeUser = targetUser === 'userB' ? userB : userA;
  const busy = isParsing || isSubmitting || isRegisteringCustom || isLookingUpWeb || isSavingLookup;

  const selectCatalogItem = (item: FoodCatalogItem, suggestedQty?: number) => {
    setSelectedFood(item);
    setQuantityInput(String(suggestedQty ?? item.base_amount));
    setCustomFormOpen(false);
    setError('');
  };

  const openCustomRegistration = (prefillName: string, prefillUnit?: string) => {
    setCustomName(prefillName);
    setCustomUnit(
      prefillUnit && BASE_UNIT_OPTIONS.includes(prefillUnit as (typeof BASE_UNIT_OPTIONS)[number])
        ? prefillUnit
        : 'g'
    );
    setCustomBaseAmount(prefillUnit === 'piece' || prefillUnit === 'serving' ? '1' : '100');
    setCustomCalories('');
    setCustomProtein('');
    setCustomCarbs('0');
    setCustomFat('0');
    setCustomFormOpen(true);
    setError('');
  };

  const handleWebLookup = async (rawQuery?: string) => {
    const query = (rawQuery ?? mealQuery).trim();
    if (query.length < 2) {
      setError('Enter a food name to look up on the web (e.g. "sattu paratha").');
      return;
    }
    if (query.length > 120) {
      setError('Web lookup query must be 120 characters or fewer.');
      return;
    }

    setError('');
    setCustomFormOpen(false);
    setWebLookupDraft(null);
    setIsLookingUpWeb(true);
    try {
      const result = await lookupFoodOnWeb(query);
      const safeUnit = BASE_UNIT_OPTIONS.includes(result.base_unit) ? result.base_unit : 'g';
      setWebLookupDraft({
        food_name: result.food_name,
        base_amount: String(result.base_amount),
        base_unit: safeUnit,
        calories: String(result.calories),
        protein_g: String(result.protein_g),
        carbs_g: String(result.carbs_g),
        fat_g: String(result.fat_g),
        preparation_note: result.preparation_note || '',
      });
    } catch (err: unknown) {
      openCustomRegistration(query);
      setError(
        err instanceof Error
          ? err.message
          : 'Web food lookup failed. Fill in the custom food form manually.'
      );
    } finally {
      setIsLookingUpWeb(false);
    }
  };

  const handleSaveLookupToCatalog = async () => {
    if (!webLookupDraft) return;
    const name = webLookupDraft.food_name.trim();
    const baseAmount = Number(webLookupDraft.base_amount);
    const caloriesRaw = webLookupDraft.calories.trim();
    const proteinRaw = webLookupDraft.protein_g.trim();
    const carbsRaw = webLookupDraft.carbs_g.trim();
    const fatRaw = webLookupDraft.fat_g.trim();
    const calories = Number(caloriesRaw);
    const protein = Number(proteinRaw);
    const carbs = carbsRaw === '' ? 0 : Number(carbsRaw);
    const fat = fatRaw === '' ? 0 : Number(fatRaw);

    if (!name) {
      setError('Food name is required before saving to catalog.');
      return;
    }
    if (!Number.isFinite(baseAmount) || baseAmount <= 0) {
      setError('Base amount must be greater than 0.');
      return;
    }
    if (caloriesRaw === '' || proteinRaw === '') {
      setError('Calories and protein are required before saving to catalog.');
      return;
    }
    if (
      !Number.isFinite(calories) ||
      calories < 0 ||
      !Number.isFinite(protein) ||
      protein < 0 ||
      !Number.isFinite(carbs) ||
      carbs < 0 ||
      !Number.isFinite(fat) ||
      fat < 0
    ) {
      setError('Calories, protein, carbs, and fat must be non-negative numbers.');
      return;
    }

    setError('');
    setIsSavingLookup(true);
    try {
      const created = await registerCustomFood({
        name,
        base_unit: webLookupDraft.base_unit,
        base_amount: baseAmount,
        calories_per_base: calories,
        protein_per_base_g: protein,
        carbs_per_base_g: carbs,
        fat_per_base_g: fat,
        priority: 1,
        source: 'web_lookup',
      });
      setSearchResults((prev) => [created, ...prev.filter((p) => p.food_id !== created.food_id)]);
      setWebLookupDraft(null);
      selectCatalogItem(created, created.base_amount);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to save looked-up food to catalog.'
      );
    } finally {
      setIsSavingLookup(false);
    }
  };

  const handleAiParse = async () => {
    const trimmed = mealQuery.trim();
    if (trimmed.length < 2) {
      setError('Enter a meal description to parse (e.g. "200g chicken breast and 2 boiled eggs").');
      return;
    }

    setError('');
    setParseMessage('');
    setIsParsing(true);
    try {
      const res = await parseMealText(trimmed);
      setParsedItems(res.items ?? []);
      if (res.fallback) {
        setParseMessage(res.message || 'AI meal parser unavailable; use direct catalog search.');
      } else if (!res.items || res.items.length === 0) {
        setParseMessage('No items extracted; try direct catalog search or add a custom food.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to parse meal right now.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleLogParsedCandidate = async (candidate: ParsedMealCandidate) => {
    if (!candidate.matched || !candidate.food_id) {
      openCustomRegistration(candidate.item, candidate.unit);
      return;
    }
    setError('');
    setIsSubmitting(true);
    try {
      const logged = await onLogMeal(targetUser, {
        food_id: candidate.food_id,
        quantity: candidate.quantity > 0 ? candidate.quantity : candidate.base_amount ?? 1,
        logged_date: loggedDate,
        unit: candidate.unit,
      });
      setLastAdded(logged);
      setParsedItems((prev) => prev.filter((item) => item !== candidate));
      // Refresh date-scoped meals after a successful log.
      try {
        const refreshed = await getMeals(backendUserIds[targetUser], { targetDate: loggedDate });
        setDateMeals(refreshed);
      } catch {
        // Non-fatal: the meal was logged; list refresh can retry on next open.
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to log meal item.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterCustom = async () => {
    const name = customName.trim();
    const baseAmount = Number(customBaseAmount);
    const caloriesRaw = customCalories.trim();
    const proteinRaw = customProtein.trim();
    const calories = Number(caloriesRaw);
    const protein = Number(proteinRaw);
    const carbs = Number(customCarbs || '0');
    const fat = Number(customFat || '0');

    if (!name) {
      setError('Custom food name is required.');
      return;
    }
    if (!Number.isFinite(baseAmount) || baseAmount <= 0) {
      setError('Base amount must be greater than 0.');
      return;
    }
    if (caloriesRaw === '' || proteinRaw === '') {
      setError('Calories and protein are required. Enter 0 only for zero-calorie items.');
      return;
    }
    if (!Number.isFinite(calories) || calories < 0 || !Number.isFinite(protein) || protein < 0) {
      setError('Calories and protein must be non-negative numbers.');
      return;
    }

    setError('');
    setIsRegisteringCustom(true);
    try {
      const created = await registerCustomFood({
        name,
        base_unit: customUnit.trim() || 'g',
        base_amount: baseAmount,
        calories_per_base: calories,
        protein_per_base_g: protein,
        carbs_per_base_g: Number.isFinite(carbs) && carbs >= 0 ? carbs : 0,
        fat_per_base_g: Number.isFinite(fat) && fat >= 0 ? fat : 0,
        priority: 1,
      });
      setSearchResults((prev) => [created, ...prev.filter((p) => p.food_id !== created.food_id)]);
      selectCatalogItem(created, created.base_amount);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to register custom food.');
    } finally {
      setIsRegisteringCustom(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFood) {
      if (searchResults.length > 0) {
        selectCatalogItem(searchResults[0]);
      } else {
        setError('Select a food from the catalog, parse with AI, or register a custom food.');
      }
      return;
    }

    const qty = Number(quantityInput);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Quantity must be greater than 0.');
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      const logged = await onLogMeal(targetUser, {
        food_id: selectedFood.food_id,
        quantity: qty,
        logged_date: loggedDate,
        unit: selectedFood.base_unit,
      });
      setLastAdded(logged);
      setSelectedFood(null);
      setMealQuery('');
      setSearchResults([]);
      setParsedItems([]);
      try {
        const refreshed = await getMeals(backendUserIds[targetUser], { targetDate: loggedDate });
        setDateMeals(refreshed);
      } catch {
        // Non-fatal refresh after a successful log.
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to log meal right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const previewFactor =
    selectedFood && Number(quantityInput) > 0
      ? Number(quantityInput) / Math.max(0.0001, selectedFood.base_amount)
      : 0;
  const previewCalories = selectedFood
    ? Math.round(selectedFood.calories_per_base * previewFactor)
    : 0;
  const previewProtein = selectedFood
    ? Number((selectedFood.protein_per_base_g * previewFactor).toFixed(1))
    : 0;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Log Meal"
      subtitle="Search the food catalog, parse with AI, or add a custom staple."
      disableDismiss={busy}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        {/* Profile + Date + Catalog Search / AI Parse Input */}
        <div className="rounded-[20px] bg-[var(--surface-1)] overflow-hidden divide-y divide-[var(--separator)]">
          <div className="min-h-[56px] px-4 py-2.5 flex items-center justify-between gap-4">
            <span className="text-[15px] font-medium text-[var(--text-primary)]">Profile</span>
            <SegmentedControl<UserId>
              ariaLabel="Meal profile"
              size="compact"
              value={targetUser}
              onChange={(val) => {
                setTargetUser(val);
                setLastAdded(null);
                setError('');
              }}
              options={[
                { value: 'userA', label: userA.label },
                { value: 'userB', label: userB.label },
              ]}
            />
          </div>

          <div className="min-h-[52px] px-4 py-2 flex flex-wrap items-center justify-between gap-3">
            <label
              htmlFor="meal-logged-date"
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
                      disabled={busy}
                      onClick={() => setLoggedDate(todayDate)}
                      className={`pressable min-h-[30px] px-2.5 rounded-[8px] text-[12px] font-medium cursor-pointer transition-colors ${
                        loggedDate === todayDate
                          ? 'bg-[var(--accent)] text-[var(--accent-on)]'
                          : 'bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setLoggedDate(yesterdayDate)}
                      className={`pressable min-h-[30px] px-2.5 rounded-[8px] text-[12px] font-medium cursor-pointer transition-colors ${
                        loggedDate === yesterdayDate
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
                id="meal-logged-date"
                type="date"
                max={todayDate}
                disabled={busy}
                value={loggedDate}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val && val <= todayDate) {
                    setLoggedDate(val);
                  }
                }}
                className="min-h-[40px] bg-transparent text-right text-[14px] font-mono text-[var(--accent)] font-medium focus:outline-none cursor-pointer"
              />
            </div>
          </div>

          <div className="px-4 py-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="meal-name"
                className="text-[13px] font-medium text-[var(--text-secondary)]"
              >
                Search catalog or describe meal
              </label>
              <button
                type="button"
                disabled={busy || mealQuery.trim().length < 2}
                onClick={handleAiParse}
                className="pressable min-h-[32px] px-2.5 rounded-[9px] bg-[var(--surface-2)] text-[13px] font-medium text-[var(--accent)] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isParsing ? 'Parsing...' : 'AI Parse'}</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
              <input
                id="meal-name"
                type="text"
                autoFocus
                disabled={busy}
                value={mealQuery}
                onChange={(e) => {
                  setMealQuery(e.target.value);
                  setError('');
                }}
                placeholder="e.g. chicken breast, soya chunks, or 2 boiled eggs"
                className="w-full min-h-[44px] bg-transparent text-[17px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none disabled:opacity-60"
              />
            </div>
          </div>
        </div>

        {/* AI Parsed Candidates */}
        {parseMessage && (
          <p className="text-[13px] text-[var(--text-secondary)] px-1">{parseMessage}</p>
        )}
        {parsedItems.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-medium text-[var(--text-secondary)] px-1">
              Parsed items
            </span>
            <div className="rounded-[20px] bg-[var(--surface-1)] overflow-hidden divide-y divide-[var(--separator)]">
              {parsedItems.map((candidate, idx) => (
                <div
                  key={`${candidate.item}-${idx}`}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[15px] font-medium text-[var(--text-primary)] truncate">
                      {candidate.matched ? candidate.name : candidate.item}
                    </div>
                    <div className="text-[13px] text-[var(--text-secondary)]">
                      {candidate.quantity} {candidate.unit} ·{' '}
                      {candidate.matched ? 'Matched in catalog' : 'Not in catalog'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLogParsedCandidate(candidate)}
                    className="pressable min-h-[38px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[13px] font-semibold text-[var(--accent)] cursor-pointer shrink-0"
                  >
                    {candidate.matched ? 'Log' : 'Add Custom'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Catalog Search Results */}
        {mealQuery.trim().length >= 2 && (
          <div className="flex flex-col gap-2">
            <div className="px-1 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                {isSearching ? 'Searching catalog...' : `Catalog matches (${searchResults.length})`}
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleWebLookup(mealQuery.trim())}
                  className="pressable text-[13px] font-medium text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                >
                  {isLookingUpWeb ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{isLookingUpWeb ? 'Looking up...' : 'Look up on web'}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openCustomRegistration(mealQuery.trim())}
                  className="pressable text-[13px] font-medium text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Custom Food</span>
                </button>
              </div>
            </div>
            {searchResults.length > 0 ? (
              <div className="max-h-48 overflow-y-auto rounded-[20px] bg-[var(--surface-1)] divide-y divide-[var(--separator)]">
                {searchResults.map((item) => {
                  const isSelected = selectedFood?.food_id === item.food_id;
                  return (
                    <button
                      key={item.food_id}
                      type="button"
                      onClick={() => selectCatalogItem(item)}
                      className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isSelected ? 'bg-[var(--surface-2)]' : 'hover:bg-[var(--surface-2)]/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[15px] font-medium text-[var(--text-primary)] truncate">
                          {item.name}
                        </div>
                        <div className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                          {item.base_amount} {item.base_unit} ·{' '}
                          <span className="text-[var(--c-protein)]">
                            {item.protein_per_base_g}g P
                          </span>{' '}
                          ·{' '}
                          <span className="text-[var(--c-calories)]">
                            {item.calories_per_base} kcal
                          </span>
                        </div>
                      </div>
                      {item.priority === 1 && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--surface-2)] text-[var(--accent)] shrink-0">
                          Staple
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              !isSearching && (
                <div className="rounded-[16px] bg-[var(--surface-1)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[13px] text-[var(--text-secondary)]">
                    No catalog match for &ldquo;{mealQuery.trim()}&rdquo;.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleWebLookup(mealQuery.trim())}
                      className="pressable min-h-[36px] px-3 rounded-[10px] bg-[var(--accent)] text-[var(--accent-on)] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-45"
                    >
                      {isLookingUpWeb ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{isLookingUpWeb ? 'Looking up...' : 'Look up on web'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openCustomRegistration(mealQuery.trim())}
                      className="pressable min-h-[36px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[13px] font-semibold text-[var(--accent)] cursor-pointer shrink-0 disabled:opacity-45"
                    >
                      Register Custom
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* Web Lookup Editable Card */}
        {webLookupDraft && (
          <div
            data-testid="web-lookup-preview"
            className="rounded-[20px] bg-[var(--surface-1)] border border-[var(--separator)] p-4 flex flex-col gap-3"
          >
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
              <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                Nutrition Facts
              </span>
            </div>

            {webLookupDraft.preparation_note && (
              <p className="text-[12px] text-[var(--text-secondary)]">
                {webLookupDraft.preparation_note}
              </p>
            )}

            <div className="flex flex-col gap-1">
              <label
                htmlFor="lookup-food-name"
                className="text-[12px] font-medium text-[var(--text-secondary)]"
              >
                Food Name
              </label>
              <input
                id="lookup-food-name"
                type="text"
                disabled={isSavingLookup}
                value={webLookupDraft.food_name}
                onChange={(e) =>
                  setWebLookupDraft((prev) =>
                    prev ? { ...prev, food_name: e.target.value } : prev
                  )
                }
                className="w-full min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="lookup-base-amount"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Base Amount
                </label>
                <input
                  id="lookup-base-amount"
                  type="number"
                  step="any"
                  min="0.1"
                  disabled={isSavingLookup}
                  value={webLookupDraft.base_amount}
                  onChange={(e) =>
                    setWebLookupDraft((prev) =>
                      prev ? { ...prev, base_amount: e.target.value } : prev
                    )
                  }
                  className="min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] tabular-nums focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="lookup-base-unit"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Base Unit
                </label>
                <select
                  id="lookup-base-unit"
                  disabled={isSavingLookup}
                  value={webLookupDraft.base_unit}
                  onChange={(e) =>
                    setWebLookupDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            base_unit: e.target.value as WebLookupDraft['base_unit'],
                          }
                        : prev
                    )
                  }
                  className="min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] focus:outline-none"
                >
                  {BASE_UNIT_OPTIONS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="lookup-calories"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Calories (kcal)
                </label>
                <input
                  id="lookup-calories"
                  type="number"
                  step="any"
                  min="0"
                  disabled={isSavingLookup}
                  value={webLookupDraft.calories}
                  onChange={(e) =>
                    setWebLookupDraft((prev) =>
                      prev ? { ...prev, calories: e.target.value } : prev
                    )
                  }
                  className="min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] tabular-nums focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="lookup-protein"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Protein (g)
                </label>
                <input
                  id="lookup-protein"
                  type="number"
                  step="any"
                  min="0"
                  disabled={isSavingLookup}
                  value={webLookupDraft.protein_g}
                  onChange={(e) =>
                    setWebLookupDraft((prev) =>
                      prev ? { ...prev, protein_g: e.target.value } : prev
                    )
                  }
                  className="min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] tabular-nums focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="lookup-carbs"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Carbs (g)
                </label>
                <input
                  id="lookup-carbs"
                  type="number"
                  step="any"
                  min="0"
                  disabled={isSavingLookup}
                  value={webLookupDraft.carbs_g}
                  onChange={(e) =>
                    setWebLookupDraft((prev) =>
                      prev ? { ...prev, carbs_g: e.target.value } : prev
                    )
                  }
                  className="min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] tabular-nums focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="lookup-fat"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Fat (g)
                </label>
                <input
                  id="lookup-fat"
                  type="number"
                  step="any"
                  min="0"
                  disabled={isSavingLookup}
                  value={webLookupDraft.fat_g}
                  onChange={(e) =>
                    setWebLookupDraft((prev) =>
                      prev ? { ...prev, fat_g: e.target.value } : prev
                    )
                  }
                  className="min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] tabular-nums focus:outline-none"
                />
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={isSavingLookup}
                onClick={() => void handleSaveLookupToCatalog()}
                className="pressable flex-1 min-h-[44px] rounded-[12px] bg-[var(--accent)] text-[var(--accent-on)] text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSavingLookup && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                )}
                <span>{isSavingLookup ? 'Saving...' : 'Save to Catalog'}</span>
              </button>
              <button
                type="button"
                disabled={isSavingLookup}
                onClick={() => {
                  setWebLookupDraft(null);
                  setError('');
                }}
                className="pressable min-h-[44px] px-4 rounded-[12px] bg-[var(--surface-2)] text-[14px] font-semibold text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Unknown Item Custom Food Registration Form */}
        {customFormOpen && (
          <div className="rounded-[20px] bg-[var(--surface-1)] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                Register Custom Staple
              </span>
              <button
                type="button"
                onClick={() => setCustomFormOpen(false)}
                className="text-[13px] text-[var(--text-secondary)] cursor-pointer"
              >
                Cancel
              </button>
            </div>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Food name (e.g. Homemade Paneer)"
              className="w-full min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                step="any"
                min="0.1"
                value={customBaseAmount}
                onChange={(e) => setCustomBaseAmount(e.target.value)}
                placeholder="Base amount (100)"
                className="min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] focus:outline-none"
              />
              <select
                value={customUnit}
                onChange={(e) => setCustomUnit(e.target.value)}
                className="min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] focus:outline-none"
              >
                {BASE_UNIT_OPTIONS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="any"
                min="0"
                value={customCalories}
                onChange={(e) => setCustomCalories(e.target.value)}
                placeholder="Calories per base"
                className="min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] focus:outline-none"
              />
              <input
                type="number"
                step="any"
                min="0"
                value={customProtein}
                onChange={(e) => setCustomProtein(e.target.value)}
                placeholder="Protein (g) per base"
                className="min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] focus:outline-none"
              />
              <input
                type="number"
                step="any"
                min="0"
                value={customCarbs}
                onChange={(e) => setCustomCarbs(e.target.value)}
                placeholder="Carbs (g, optional)"
                className="min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] focus:outline-none"
              />
              <input
                type="number"
                step="any"
                min="0"
                value={customFat}
                onChange={(e) => setCustomFat(e.target.value)}
                placeholder="Fat (g, optional)"
                className="min-h-[42px] px-3 rounded-[10px] bg-[var(--surface-2)] text-[15px] text-[var(--text-primary)] focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={isRegisteringCustom}
              onClick={handleRegisterCustom}
              className="pressable w-full min-h-[44px] rounded-[12px] bg-[var(--surface-2)] text-[15px] font-semibold text-[var(--accent)] cursor-pointer disabled:opacity-50"
            >
              {isRegisteringCustom ? 'Saving Staple...' : 'Save Custom Staple'}
            </button>
          </div>
        )}

        {/* Selected Food Quantity & Live Macro Preview */}
        {selectedFood && (
          <div className="rounded-[20px] bg-[var(--surface-1)] overflow-hidden divide-y divide-[var(--separator)]">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[15px] font-semibold text-[var(--text-primary)] truncate">
                  {selectedFood.name}
                </div>
                <div className="text-[12px] text-[var(--text-secondary)]">
                  Base: {selectedFood.base_amount} {selectedFood.base_unit} ({selectedFood.calories_per_base} kcal · {selectedFood.protein_per_base_g}g P)
                </div>
              </div>
              <div className="text-[13px] font-medium tabular-nums shrink-0 text-right">
                <span className="text-[var(--c-protein)]">{previewProtein}g P</span> ·{' '}
                <span className="text-[var(--c-calories)]">{previewCalories} kcal</span>
              </div>
            </div>

            <div className="min-h-[54px] px-4 py-2 flex items-center justify-between gap-4">
              <label
                htmlFor="meal-quantity"
                className="text-[15px] font-medium text-[var(--text-primary)]"
              >
                Quantity ({selectedFood.base_unit})
              </label>
              <input
                id="meal-quantity"
                type="number"
                step="any"
                min="0.1"
                disabled={busy}
                value={quantityInput}
                onChange={(e) => setQuantityInput(e.target.value)}
                className="w-28 min-h-[40px] px-3 rounded-[10px] bg-[var(--surface-2)] text-right text-[16px] font-medium text-[var(--text-primary)] tabular-nums focus:outline-none"
              />
            </div>
          </div>
        )}

        {error && (
          <p className="text-[13px] text-[var(--accent-red)] px-1" role="alert">
            {error}
          </p>
        )}

        {lastAdded && (
          <div className="rounded-[16px] bg-[var(--surface-1)] px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[15px] font-medium text-[var(--text-primary)] truncate">
                Logged {lastAdded.name}
              </div>
              <div className="text-[13px] text-[var(--text-secondary)] truncate">
                {lastAdded.quantity} {lastAdded.base_unit} · {lastAdded.logged_date}
              </div>
            </div>
            <div className="text-[13px] font-medium tabular-nums shrink-0 text-right">
              <span className="text-[var(--c-protein)]">+{lastAdded.protein_g}</span>
              <span className="text-[12px] font-normal text-[var(--text-secondary)]">g P</span> ·{' '}
              <span className="text-[var(--c-calories)]">{lastAdded.calories}</span>
              <span className="text-[12px] font-normal text-[var(--text-secondary)]"> kcal</span>
            </div>
          </div>
        )}

        {/* Logged-date scoped totals (driven by loggedDate, not the parent selectedDate) */}
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-medium text-[var(--text-secondary)] px-1">
            {loggedDate === todayDate ? "Today's totals" : `Totals on ${loggedDate}`} ({activeUser.label})
            {isLoadingDateMeals ? ' · loading…' : ''}
          </span>
          {(() => {
            const mealsForTotals = dateMeals
              ? dateMeals
              : loggedDate === selectedDate
                ? activeUser.meals.map((m) => ({
                    log_id: m.id,
                    protein_g: m.protein,
                    calories: m.calories,
                    carbs_g: m.carbs,
                    fat_g: m.fat,
                  }))
                : [];
            const totalProtein = mealsForTotals.reduce((s, m) => s + Number(m.protein_g || 0), 0);
            const totalCalories = mealsForTotals.reduce((s, m) => s + Number(m.calories || 0), 0);
            return (
              <div className="rounded-[20px] bg-[var(--surface-1)] overflow-hidden divide-y divide-[var(--separator)]">
                <div className="min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-2 text-[15px] text-[var(--text-primary)]">
                    <span className="w-2 h-2 rounded-full bg-[var(--c-protein)]" aria-hidden="true" />
                    Protein
                  </span>
                  <span className="text-[15px] font-medium tabular-nums text-right">
                    <span className="text-[var(--c-protein)]">{Number(totalProtein.toFixed(1))}</span>
                    <span className="text-[12px] font-normal text-[var(--text-secondary)] ml-0.5">g</span>{' '}
                    <span className="text-[13px] font-normal text-[var(--text-secondary)]">
                      / {activeUser.proteinTarget}
                      <span className="text-[12px] ml-0.5">g</span>
                    </span>
                  </span>
                </div>
                <div className="min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-2 text-[15px] text-[var(--text-primary)]">
                    <span className="w-2 h-2 rounded-full bg-[var(--c-calories)]" aria-hidden="true" />
                    Calories
                  </span>
                  <span className="text-[15px] font-medium tabular-nums text-right">
                    <span className="text-[var(--c-calories)]">
                      {Math.round(totalCalories).toLocaleString()}
                    </span>{' '}
                    <span className="text-[13px] font-normal text-[var(--text-secondary)]">
                      / {activeUser.calorieTarget.toLocaleString()}
                      <span className="text-[12px] ml-0.5">kcal</span>
                    </span>
                  </span>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Meals logged on loggedDate */}
        {(() => {
          const listMeals = dateMeals
            ? dateMeals.map((m) => ({
                id: m.log_id,
                name: `${m.name} (${m.quantity} ${m.base_unit})`,
                protein: Number(m.protein_g.toFixed(1)),
                calories: Math.round(m.calories),
              }))
            : loggedDate === selectedDate
              ? activeUser.meals
              : [];
          if (listMeals.length === 0) return null;
          return (
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium text-[var(--text-secondary)] px-1">
                Logged meals on {loggedDate} ({listMeals.length})
              </span>
              <div className="rounded-[20px] bg-[var(--surface-1)] overflow-hidden divide-y divide-[var(--separator)]">
                {listMeals.map((meal) => (
                  <div
                    key={meal.id}
                    className="min-h-[52px] pl-4 pr-2 py-2 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[15px] text-[var(--text-primary)] truncate">
                        {meal.name}
                      </div>
                      <div className="text-[13px] text-[var(--text-secondary)] tabular-nums">
                        <span className="font-medium text-[var(--c-protein)]">{meal.protein}g P</span>{' '}
                        ·{' '}
                        <span className="font-medium text-[var(--c-calories)]">
                          {meal.calories} kcal
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void (async () => {
                          await onDeleteMeal(targetUser, meal.id);
                          try {
                            const refreshed = await getMeals(backendUserIds[targetUser], {
                              targetDate: loggedDate,
                            });
                            setDateMeals(refreshed);
                          } catch {
                            // Non-fatal refresh.
                          }
                        })()
                      }
                      aria-label={`Remove ${meal.name}`}
                      className="pressable min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-[12px] text-[var(--text-secondary)] hover:text-[var(--accent-red)] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.8} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Primary Submit Action */}
        <button
          type="submit"
          disabled={busy || Boolean(webLookupDraft) || (!selectedFood && searchResults.length === 0)}
          className="pressable w-full min-h-[52px] rounded-[12px] bg-[var(--accent)] text-[var(--accent-on)] text-[17px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
        >
          {isSubmitting ? (
            <>
              <span
                className="w-4 h-4 rounded-full border-2 border-white/35 border-t-white animate-spin"
                aria-hidden="true"
              />
              <span>Logging meal...</span>
            </>
          ) : (
            <span>Add Meal</span>
          )}
        </button>
      </form>
    </BottomSheet>
  );
};
