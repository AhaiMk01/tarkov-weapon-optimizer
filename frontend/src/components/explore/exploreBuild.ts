import type { ExplorePoint, OptimizeResponse } from '../../api/client';
import { solvedTedOf } from '../../solver/loadedGun';
import { certificationOf } from '../../solver/types';
import { statView, type StatKind } from '../common/statFormat';

const MOA_UNKNOWN = 0;

export function pointAsBuild(point: ExplorePoint): OptimizeResponse {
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
      ...point.unrounded,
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
  kind: Extract<StatKind, 'ted' | 'ergo' | 'recoil' | 'price'>;
  label?: string;
  value: number;
}

export const tedLabelKey = (loaded: boolean | undefined): string => (loaded ? 'ui.chart_ted_loaded' : 'ui.chart_ted');

/** TED of a point on a TED curve, before the rounding of the plotted `ted`, which can turn a small negative TED into 0. */
export const pointTedOf = ({ ted, unrounded }: Pick<ExplorePoint, 'ted' | 'unrounded'>): number | undefined => (ted === undefined ? undefined : solvedTedOf(unrounded));

export function pointFiguresOf(point: Pick<ExplorePoint, 'ted' | 'unrounded' | 'loaded' | 'ergo' | 'recoil_v' | 'price'>, t: (key: string) => string): PointFigure[] {
  const ted = pointTedOf(point);
  return [
    ...(ted === undefined ? [] : [{ kind: 'ted' as const, label: t(tedLabelKey(point.loaded)), value: ted }]),
    { kind: 'ergo', label: t('ui.chart_ergonomics'), value: point.ergo },
    { kind: 'recoil', label: t('sidebar.recoil_v'), value: point.recoil_v },
    { kind: 'price', value: point.price },
  ];
}

export function pointLabelOf(point: ExplorePoint, t: (key: string) => string): string {
  const figures = pointFiguresOf(point, t).map(({ kind, label, value }) => [label, statView(kind, value, t).text].filter(Boolean).join(' '));
  return [point.weapon_name, ...figures].filter(Boolean).join(' · ');
}

/**
 * Two points are the same point when their weapon and plotted coordinates agree. A live sweep republishes every point as a fresh object with each
 * snapshot, so a pinned point is followed by this identity rather than by object identity.
 */
export const samePoint = (a: ExplorePoint, b: ExplorePoint): boolean =>
  a.weapon_id === b.weapon_id && a.ergo === b.ergo && a.ted === b.ted && a.recoil_v === b.recoil_v && a.recoil_h === b.recoil_h && a.price === b.price;
