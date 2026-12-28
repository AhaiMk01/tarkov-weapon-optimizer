/**
 * The limits of one frontier DP attempt (ADR 0014, gate 3). An attempt that passes any of them ends in {@link FrontierStopped}: it has no answer, no bound
 * and no best build so far, and the Precise MILP takes the request with the time that is left.
 *
 * All limits but the time are counts, so they stop the same request at the same place on every device. The counts are per cost weighting: an Explore curve
 * needs two (its endpoints trade recoil and price differently), and each has its own frontiers. The time covers the whole attempt.
 */
import type { RuntimeGuard } from '../../runtimeGuard';

export type FrontierStop = 'labels' | 'table' | 'pairs' | 'pruning' | 'deadline' | 'cancelled';

export class FrontierStopped extends Error {
  readonly stop: FrontierStop;
  constructor(stop: FrontierStop) {
    super(`the frontier DP stopped: ${stop}`);
    this.name = 'FrontierStopped';
    this.stop = stop;
  }
}

export interface FrontierLimits {
  /** Labels one step may hold at once (memory). */
  readonly stepLabels: number;
  /** Cells of one lookup table (memory, 8 bytes each). The early-pruning table is made to fit; a step that needs a larger one of another kind stops. */
  readonly tableCells: number;
  /** A step that holds more candidates than this is pruned in place before it goes on (memory). */
  readonly pruneEvery: number;
  /** Label sums for one cost weighting. */
  readonly pairs: number;
  /** Staircase reads and writes of the pruning for one cost weighting. */
  readonly pruneWork: number;
  /** Wall time of the attempt; never more than the request has left. */
  readonly milliseconds: number;
}

export const FRONTIER_LIMITS: FrontierLimits = {
  stepLabels: 1_000_000,
  tableCells: 4_194_304,
  pruneEvery: 262_144,
  pairs: 150_000_000,
  pruneWork: 50_000_000,
  milliseconds: 10_000,
};

/** A cancel message is only dispatched across a macrotask yield, so the DP yields this often. */
const YIELD_EVERY_MS = 100;
/** Work units between two looks at the clock. */
const CHECK_EVERY = 1 << 18;

export class Fuse {
  readonly limits: FrontierLimits;
  /** Set by {@link check}: the loop that sees it awaits {@link pause}. */
  pauseDue = false;
  readonly counters = { pairs: 0, pruneWork: 0, largestStep: 0 };
  private readonly guard: RuntimeGuard;
  private readonly deadline: number;
  private unchecked = 0;
  private yieldedAt: number;

  /** `deadline`: when the attempt must end, on the guard's clock. */
  constructor(guard: RuntimeGuard, limits: FrontierLimits, deadline: number) {
    this.guard = guard;
    this.limits = limits;
    this.deadline = deadline;
    this.yieldedAt = guard.now();
  }

  spendPairs(pairs: number): void {
    this.counters.pairs += pairs;
    if (this.counters.pairs > this.limits.pairs) throw new FrontierStopped('pairs');
    this.unchecked += pairs;
    if (this.unchecked >= CHECK_EVERY) this.check();
  }

  spendPruning(work: number): void {
    this.counters.pruneWork += work;
    if (this.counters.pruneWork > this.limits.pruneWork) throw new FrontierStopped('pruning');
    this.unchecked += work;
    if (this.unchecked >= CHECK_EVERY) this.check();
  }

  holdStep(labels: number): void {
    if (labels > this.counters.largestStep) this.counters.largestStep = labels;
    if (labels > this.limits.stepLabels) throw new FrontierStopped('labels');
  }

  /** Called before the table is allocated. */
  holdTable(cells: number): void {
    if (cells > this.limits.tableCells) throw new FrontierStopped('table');
  }

  check(): void {
    this.unchecked = 0;
    if (this.guard.cancelled()) throw new FrontierStopped('cancelled');
    const now = this.guard.now();
    if (now >= this.deadline) throw new FrontierStopped('deadline');
    this.pauseDue = now - this.yieldedAt >= YIELD_EVERY_MS;
  }

  async pause(): Promise<void> {
    await this.guard.yieldMacrotask();
    this.yieldedAt = this.guard.now();
    this.check();
  }
}
