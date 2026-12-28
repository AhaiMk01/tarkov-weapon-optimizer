import type { PhysicalBlueprint } from './blueprint';
import type { ColumnValues } from './decode';
import type { LpWriter } from './lpText';
import type { TemplateGraph, TemplateSlot } from './templateGraph';

export const countName = (template: number): string => `n_${template}`;
export const edgeName = (rawSlot: number, child: number): string => `e_${rawSlot}_${child}`;

/**
 * `plain`: the model of docs/proofs/count-model.md section 17. `tight`: the same integer points with fewer columns and conflict rows (section 22).
 */
export type GroupedForm = 'plain' | 'tight';

interface SlotGroup {
  index: number;
  members: TemplateSlot[];
  /** The columns that add up to the parts in these slots. */
  columns: string[];
  capacity: number;
}

interface Flow {
  slots: SlotGroup;
  column: string;
  upper: number;
}

interface ChildGroup {
  children: number[];
  flows: Flow[];
  /** The one flow of the group is the sum of the children's counts, so the counts stand in for it and it gets no column (tight form). */
  counted: boolean;
}

export interface GroupedSlots {
  readonly form: GroupedForm;
  declareFlows(writer: LpWriter): void;
  writeAssignmentRows(writer: LpWriter): void;
  blockedSlotColumns(slot: TemplateSlot): readonly string[];
  expand(values: ColumnValues, tolerance: number): ColumnValues | null;
}

/** Index complete bipartite blocks of the active slot/child graph. A blocked slot keeps its own occupancy row. */
function groupSlots(blueprint: PhysicalBlueprint, graph: TemplateGraph, form: GroupedForm): GroupedSlots | null {
  const blocked = new Set<number>();
  for (let t = 1; t < graph.templateCount; t++) {
    if (graph.active[t]) for (const raw of blueprint.slotConflictsOf(t)) blocked.add(raw);
  }
  const slotsBySignature = new Map<string, SlotGroup>();
  const slotsByIndex = graph.slots.map(slot => {
    const key = blocked.has(slot.rawIdx) ? `slot:${slot.rawIdx}` : `${slot.required}:${slot.candidates.join(',')}`;
    let group = slotsBySignature.get(key);
    if (group === undefined) {
      group = { index: slotsBySignature.size, members: [], columns: [], capacity: 0 };
      slotsBySignature.set(key, group);
    }
    group.members.push(slot);
    group.capacity += graph.maxCopies[slot.owner];
    return group;
  });
  const childrenBySignature = new Map<string, ChildGroup>();
  let flowCount = 0;
  for (let t = 1; t < graph.templateCount; t++) {
    if (!graph.active[t]) continue;
    const neighbors = [...new Set(graph.slotsHolding[t].map(slot => slotsByIndex[slot.index]))].sort((a, b) => a.index - b.index);
    const key = neighbors.map(group => group.index).join(',');
    let group = childrenBySignature.get(key);
    if (group === undefined) {
      const index = childrenBySignature.size;
      const flows = neighbors.map(slots => ({ slots, column: `gf_${index}_${slots.index}`, upper: 0 }));
      group = { children: [], flows, counted: form === 'tight' && flows.length === 1 };
      childrenBySignature.set(key, group);
      flowCount += flows.length;
    }
    group.children.push(t);
  }
  if (flowCount >= graph.edgeCount) return null;
  const childGroups = [...childrenBySignature.values()];
  for (const group of childGroups) {
    const demand = group.children.reduce((total, t) => total + graph.maxCopies[t], 0);
    for (const flow of group.flows) {
      flow.upper = Math.min(demand, flow.slots.capacity);
      flow.slots.columns.push(...(group.counted ? group.children.map(countName) : [flow.column]));
    }
  }
  return {
    form,
    declareFlows(writer) {
      for (const group of childGroups) {
        if (group.counted) continue;
        for (const flow of group.flows) writer.addColumn(flow.column, 'continuous', 0, flow.upper, false);
      }
    },
    writeAssignmentRows(writer) {
      for (const [index, group] of childGroups.entries()) {
        if (group.counted) continue;
        const terms: [string, number][] = group.children.map(t => [countName(t), 1]);
        for (const flow of group.flows) terms.push([flow.column, -1]);
        writer.addRow(`gf_in_${index}`, terms, '=', 0);
      }
      for (const group of slotsBySignature.values()) {
        const terms: [string, number][] = group.columns.map(column => [column, 1]);
        let roots = 0;
        for (const slot of group.members) {
          if (slot.owner === 0) roots++;
          else terms.push([countName(slot.owner), -1]);
        }
        writer.addRow(`gf_slot_${group.index}`, terms, group.members[0].required ? '=' : '<=', roots);
      }
    },
    blockedSlotColumns: slot => slotsByIndex[slot.index].columns,
    expand(values, tolerance) {
      const counts = Array.from(graph.active, (active, t) => {
        if (t === 0) return 1;
        return active ? boundedInteger(values[countName(t)], graph.maxCopies[t], tolerance) : 0;
      });
      if (counts.some(Number.isNaN)) return null;
      const available = graph.slots.map(slot => counts[slot.owner]);
      const expanded: Record<string, number> = { ...values };
      for (const slot of graph.slots) {
        for (const t of slot.candidates) expanded[edgeName(slot.rawIdx, t)] = 0;
      }
      // Inside a complete block any child may use any member slot. Each placement exhausts a
      // demand, a slot capacity, or the block flow; the remaining margins stay integral.
      for (const group of childGroups) {
        let childIndex = 0;
        for (const flow of group.flows) {
          const flowed = group.counted ? group.children.reduce((total, t) => total + counts[t], 0) : values[flow.column];
          let remaining = boundedInteger(flowed, flow.upper, tolerance);
          if (Number.isNaN(remaining)) return null;
          let slotIndex = 0;
          while (remaining > 0) {
            while (childIndex < group.children.length && counts[group.children[childIndex]] === 0) childIndex++;
            const members = flow.slots.members;
            while (slotIndex < members.length && available[members[slotIndex].index] === 0) slotIndex++;
            if (childIndex === group.children.length || slotIndex === members.length) return null;
            const child = group.children[childIndex];
            const slot = members[slotIndex];
            const amount = Math.min(remaining, counts[child], available[slot.index]);
            expanded[edgeName(slot.rawIdx, child)] = amount;
            remaining -= amount;
            counts[child] -= amount;
            available[slot.index] -= amount;
          }
        }
        if (group.children.some(t => counts[t] !== 0)) return null;
      }
      if (graph.slots.some(slot => slot.required && available[slot.index] !== 0)) return null;
      return expanded;
    },
  };
}

function boundedInteger(value: number, upper: number, tolerance: number): number {
  const n = Math.round(value);
  return Number.isSafeInteger(n) && n >= 0 && n <= upper && Math.abs(n - value) <= tolerance ? n : NaN;
}

// Each immutable graph belongs to one prepared domain and one copy policy. Weight nodes share its groups.
const memo: Record<GroupedForm, WeakMap<TemplateGraph, GroupedSlots | null>> = { plain: new WeakMap(), tight: new WeakMap() };

export function groupedSlotsOf(blueprint: PhysicalBlueprint, graph: TemplateGraph, form: GroupedForm): GroupedSlots | null {
  let groups = memo[form].get(graph);
  if (groups === undefined) {
    groups = groupSlots(blueprint, graph, form);
    memo[form].set(graph, groups);
  }
  return groups;
}
