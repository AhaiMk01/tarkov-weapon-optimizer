import type { MOAFloorRequest, OptimizeRequest } from '../../api/client';
import { reasonViewOf } from '../common/resultView';
import { formatPrice } from '../common/statFormat';
import type { ExploreState, ExploreTradeoff } from '../../runs/runState';

export type SharedRequest = MOAFloorRequest & Pick<OptimizeRequest, 'max_moa'>;

type Translate = (key: string, params: Record<string, string | number>) => string;

const LIMIT_LABELS = {
  max_price: (v, t) => `${t('constraints.budget_limit', {})} ≤ ${formatPrice(v)}`,
  min_ergonomics: (v, t) => `${t('constraints.min_ergo', {})} ≥ ${v}`,
  min_mag_capacity: (v, t) => `${t('constraints.min_mag_capacity', {})} ≥ ${v}`,
  max_moa: (v, t) => `${t('constraints.max_moa', {})} ≤ ${v.toFixed(2)}`,
  prevent_overswing: (_, t) => t('constraints.prevent_overswing', {}),
  include_items: (v, t) => t('explore.locked_parts', { count: v.length }),
  include_categories: (v, t) => t('explore.required_types', { count: v.length }),
  exclude_items: (v, t) => t('explore.banned_parts', { count: v.length }),
  exclude_categories: (v, t) => t('explore.banned_types', { count: v.length }),
} satisfies { [K in keyof SharedRequest]?: (value: NonNullable<SharedRequest[K]>, t: Translate) => string };

export type InheritedLimitId = keyof typeof LIMIT_LABELS;
const LIMIT_IDS = Object.keys(LIMIT_LABELS) as InheritedLimitId[];

export interface ExploreLimit<Id extends string = InheritedLimitId> {
  id: Id;
  label: string;
}

function labelOf(id: InheritedLimitId, request: SharedRequest, t: Translate): string | null {
  const value = request[id];
  return value === undefined ? null : (LIMIT_LABELS[id] as (value: unknown, t: Translate) => string)(value, t);
}

export function inheritedLimitsOf(request: SharedRequest, t: Translate): ExploreLimit[] {
  return LIMIT_IDS.flatMap(id => {
    const label = labelOf(id, request, t);
    return label === null ? [] : [{ id, label }];
  });
}

export interface AxisLimit {
  tradeoff: ExploreTradeoff;
  value: number;
}

const AXIS_LIMITS: Record<ExploreTradeoff, { shared: 'max_price' | 'min_ergonomics' | null; label: (v: number, t: Translate) => string }> = {
  price: { shared: 'max_price', label: (v, t) => `${t('explore.limit_price', {})} ≤ ${formatPrice(v)}` },
  recoil: { shared: null, label: (v, t) => `${t('explore.limit_recoil', {})} ≤ ${v}` },
  ergo: { shared: 'min_ergonomics', label: (v, t) => `${t('explore.limit_ergo', {})} ≥ ${v}` },
};

export function overridingLimitOf(tradeoff: ExploreTradeoff, request: SharedRequest, t: Translate): string | null {
  const { shared } = AXIS_LIMITS[tradeoff];
  return shared === null ? null : labelOf(shared, request, t);
}

export type RecoveryId = InheritedLimitId | 'axis_limit' | 'loaded_round' | 'flea_available' | 'barter_available';

export function recoveryActionsOf(request: SharedRequest, axis: AxisLimit | null, t: Translate): ExploreLimit<RecoveryId>[] {
  const remove = (limit: string): string => t('explore.remove_limit', { limit });
  const actions: ExploreLimit<RecoveryId>[] = inheritedLimitsOf(request, t).map(({ id, label }) => ({ id, label: remove(label) }));
  if (axis !== null && axis.value > 0 && overridingLimitOf(axis.tradeoff, request, t) === null) {
    actions.push({ id: 'axis_limit', label: remove(AXIS_LIMITS[axis.tradeoff].label(axis.value, t)) });
  }
  if (request.loaded_round != null) actions.push({ id: 'loaded_round', label: t('relax.loaded_round', {}) });
  if (request.flea_available === false) actions.push({ id: 'flea_available', label: t('relax.flea_available', {}) });
  if (request.barter_available === false) actions.push({ id: 'barter_available', label: t('relax.barter_available', {}) });
  return actions;
}

export function hasNoBuildsUnderLimits({ phase, runs }: Pick<ExploreState, 'phase' | 'runs'>): boolean {
  if (phase !== 'settled' || runs.some(r => (r.response?.points.length ?? 0) > 0)) return false;
  return runs.some(({ response }) => response?.curve_status === 'infeasible' || reasonViewOf(response?.reason)?.kind === 'model_empty');
}
