import type { ExplorePoint, OptimizeResponse } from '../../api/client';
import { overswingPercent, trueErgoDelta } from '../../solver/trueErgo';
import { certificationOf } from '../../solver/types';

const MOA_UNKNOWN = 0;

export function pointAsBuild(point: ExplorePoint, equipErgoModifier = 0): OptimizeResponse {
  const weight = point.selected_items.reduce((sum, item) => sum + (item.weight ?? 0), point.selected_preset?.weight ?? 0);
  return {
    status: point.status,
    precision_request: point.precision_request,
    precision_resolved: point.precision_resolved,
    model_qualification: point.model_qualification,
    moa_qualification: point.moa_qualification,
    ...certificationOf(point),
    selected_items: point.selected_items,
    selected_item_ids: point.selected_item_ids,
    selected_preset: point.selected_preset,
    slot_pairs: point.slot_pairs,
    objective_value: point.objective_value,
    optimization: point.optimization,
    solve_time_ms: point.solve_time_ms,
    ...(point.reason === undefined ? {} : { reason: point.reason }),
    final_stats: {
      ergonomics: point.ergo,
      recoil_vertical: point.recoil_v,
      recoil_horizontal: point.recoil_h,
      total_price: point.price,
      total_weight: weight,
      true_ergo_delta: point.ted ?? trueErgoDelta(point.ergo, weight, equipErgoModifier),
      overswing_pct: overswingPercent(point.ergo, weight, equipErgoModifier),
      moa: MOA_UNKNOWN,
    },
  };
}

export function withoutCurveProof(build: OptimizeResponse): OptimizeResponse {
  return {
    ...build,
    status: 'feasible',
    physical_certificate: 'feasible',
    proof_authority: undefined,
    objective_value: null,
    optimization: { ...build.optimization, lower_bound: null, upper_bound: null, absolute_gap: null },
  };
}

export interface PointFigure {
  kind: 'ted' | 'ergo' | 'recoil' | 'price';
  text: string;
}

export function pointFiguresOf(point: Pick<ExplorePoint, 'ted' | 'ergo' | 'recoil_v' | 'price'>, t: (key: string) => string): PointFigure[] {
  return [
    ...(point.ted === undefined ? [] : [{ kind: 'ted' as const, text: `${t('ui.chart_ted')} ${point.ted.toFixed(1)}` }]),
    { kind: 'ergo', text: `${t('ui.chart_ergonomics')} ${point.ergo.toFixed(1)}` },
    { kind: 'recoil', text: `${t('item.recoil')} ${point.recoil_v.toFixed(1)}` },
    { kind: 'price', text: `₽${point.price.toLocaleString()}` },
  ];
}

/**
 * Two points are the same point when their weapon and plotted coordinates agree. A live sweep republishes every point as a fresh object with each
 * snapshot, so a pinned point is followed by this identity rather than by object identity.
 */
export const samePoint = (a: ExplorePoint, b: ExplorePoint): boolean =>
  a.weapon_id === b.weapon_id && a.ergo === b.ergo && a.ted === b.ted && a.recoil_v === b.recoil_v && a.recoil_h === b.recoil_h && a.price === b.price;
