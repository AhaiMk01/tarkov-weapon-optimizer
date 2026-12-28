// Faults planted in the frontier DP (ADR 0014, decision 4.3). A check that does not notice them is no evidence. Each fault replaces one method of the solver while
// a body runs and is taken out again. No file changes.
//
// Differential helper: may import production code (reference/independenceScan.ts); no non-differential file may import this one.
import { Closure } from '../../src/solver/physical/frontier/closure';
import { Frontier } from '../../src/solver/physical/frontier/frontier';
import type { Labels } from '../../src/solver/physical/frontier/labels';

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- the faults reach into private methods */
type Method = (this: any, ...args: any[]) => any;

export interface Fault {
  name: string;
  /** Whether the closure check can see it: it looks at one base at a time, so a missing base is for the oracle alone. */
  closureSees: boolean;
  target: object;
  method: string;
  broken(original: Method): Method;
}

const withoutLast = (labels: Labels): Labels => {
  const n = labels.n - 1, cut = <A extends Float64Array | Int32Array>(a: A): A => a.subarray(0, n) as A;
  return {
    ...labels, n, E: cut(labels.E), W: cut(labels.W), C: cut(labels.C), M: labels.M && cut(labels.M), L: labels.L && cut(labels.L),
    set: cut(labels.set), left: cut(labels.left), right: cut(labels.right), mark: cut(labels.mark),
  };
};

export const FAULTS: readonly Fault[] = [
  {
    name: 'a filled slot is forgotten although a part that blocks it can still come', closureSees: true, target: Frontier.prototype, method: 'live',
    broken: original => function (future: { parts: Uint8Array; slots: Uint8Array }) {
      const slotBits = [...(this.slotBit as Map<number, number>).values()].reduce((mask, bit) => mask | (1n << BigInt(bit)), 0n);
      return original.call(this, { parts: future.parts, slots: new Uint8Array(future.slots.length) }) & ~slotBits;
    },
  },
  { name: 'conflicts are forgotten after each slot', closureSees: true, target: Frontier.prototype, method: 'keepAfterSlot', broken: () => () => 0n },
  {
    name: 'one undominated label is lost per slot', closureSees: true, target: Frontier.prototype, method: 'slotUnion',
    broken: original => {
      const cuts = new WeakMap<Labels, Labels>();
      return async function (slot: unknown) {
        const union = (await original.call(this, slot)) as Labels;
        if (union.n < 2) return union;
        let cut = cuts.get(union);
        if (cut === undefined) { cut = withoutLast(union); cuts.set(union, cut); }
        return cut;
      };
    },
  },
  {
    name: 'the weight is rounded', closureSees: true, target: Frontier.prototype, method: 'labels',
    broken: original => {
      const rounded = new WeakSet<Float64Array>();
      return function () {
        const codes = this.W.codes as Float64Array;
        if (!rounded.has(codes)) {
          rounded.add(codes);
          const grid = Math.max(1, Math.round(codes.reduce((a, b) => Math.max(a, Math.abs(b)), 0) / 8));
          codes.forEach((code, t) => { codes[t] = Math.round(code / grid) * grid; });
        }
        return original.call(this);
      };
    },
  },
  {
    name: 'a base is left out', closureSees: false, target: Closure.prototype, method: 'boundedBases',
    broken: original => async function (ergo: unknown) { const bases = (await original.call(this, ergo)) as unknown[]; return bases.length > 1 ? bases.slice(1) : bases; },
  },
];

export async function withFault<T>({ target, method, broken }: Fault, body: () => Promise<T>): Promise<T> {
  const methods = target as Record<string, Method>, original = methods[method];
  if (typeof original !== 'function') throw new Error(`no method ${method} to break`);
  methods[method] = broken(original);
  try {
    return await body();
  } finally {
    methods[method] = original;
  }
}
