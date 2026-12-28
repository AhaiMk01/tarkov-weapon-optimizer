/** The exact TED of a build from its raw ergonomics and weight: the validator's definition, in rationals. */
import { RAT_ONE, RAT_ZERO, rat, ratAdd, ratFromDouble, ratMax, ratMin, ratMul, ratSub, type Rat } from '../exact';
import { exactWeightPenalty } from '../spatial';

const HUNDRED = rat(100n);

export const ergonomicsOf = (raw: Rat): Rat => ratMin(HUNDRED, ratMax(RAT_ZERO, raw));
export const gearFactor = (modifier: number): Rat => ratMax(RAT_ZERO, ratAdd(RAT_ONE, ratFromDouble(modifier)));
export const tedOf = (raw: Rat, weight: Rat, gear: Rat): Rat => ratSub(ergonomicsOf(ratMul(ergonomicsOf(raw), gear)), exactWeightPenalty(weight));
