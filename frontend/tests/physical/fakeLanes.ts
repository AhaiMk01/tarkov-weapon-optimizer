// Injected solve lanes for the pool tests of Precise and Fast (`solvePrecise.pool.test.ts`, `solveFast.pool.test.ts`).
import type { HighsOptions, NativeResult, SolveExtras } from '../../src/solver/native';
import { AbandonedSolveError } from '../../src/solver/native/pool';
import type { SolveLanes, SolveTicket } from '../../src/solver/native/pool';
import type { SolveFn } from '../../src/solver/physical/nativeSolve';
import { rng } from './randomWorlds';

export interface FakeLanes extends SolveLanes {
  started: number;
  abandoned: number;
  maxInFlight: number;
  inFlight: () => number;
}

/** `size` lanes that run `solve` after a random delay (and hold the answer another random delay), finishing in a random order. Seeded. */
export function fakeLanes(solve: SolveFn, size: number, seed: number, maxDelayMs = 6): FakeLanes {
  const rand = rng(seed);
  const delay = (): Promise<void> => new Promise(resolve => setTimeout(resolve, Math.floor(rand() * maxDelayMs)));
  const running = new Set<object>();
  const lanes: FakeLanes = {
    size, started: 0, abandoned: 0, maxInFlight: 0,
    inFlight: () => running.size,
    start(lpText: string, options: HighsOptions, extras: SolveExtras): SolveTicket {
      lanes.started++;
      const token = {};
      running.add(token);
      lanes.maxInFlight = Math.max(lanes.maxInFlight, running.size);
      let abandon: () => void = () => undefined;
      const result = new Promise<NativeResult>((resolve, reject) => {
        let gone = false;
        abandon = () => { if (!gone) { gone = true; running.delete(token); lanes.abandoned++; reject(new AbandonedSolveError()); } };
        void (async () => {
          await delay();
          if (gone) return;
          try {
            const r = await solve(lpText, options, extras);
            await delay();
            if (!gone) { gone = true; running.delete(token); resolve(r); }
          } catch (error) {
            if (!gone) { gone = true; running.delete(token); reject(error); }
          }
        })();
      });
      result.catch(() => undefined);
      return { result, abandon: () => abandon(), promote: () => undefined };
    },
  };
  return lanes;
}

export interface HangingLanes extends SolveLanes {
  /** One entry per started solve. */
  tickets: { abandoned: boolean }[];
}

/** `size` lanes whose solves never finish on their own: only an abandonment ends them. */
export function hangingLanes(size: number): HangingLanes {
  const tickets: { abandoned: boolean }[] = [];
  return {
    size, tickets,
    start: () => {
      const state = { abandoned: false };
      tickets.push(state);
      let abandon: () => void = () => undefined;
      const result = new Promise<NativeResult>((_, reject) => { abandon = () => { state.abandoned = true; reject(new AbandonedSolveError()); }; });
      result.catch(() => undefined);
      return { result, abandon: () => abandon(), promote: () => undefined };
    },
  };
}
