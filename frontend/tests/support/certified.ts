import type { Certification, ProofAuthority } from '../../src/solver/types';

/** A fixture as a test writes it: the certificate and its authority can be overridden one at a time. */
export type Draft<T extends Certification> = Omit<T, keyof Certification> & { physical_certificate: Certification['physical_certificate']; proof_authority?: ProofAuthority };

/** The fixture with an authority exactly when it is certified: the draft's own, or `native_two_seed`. */
export function certified<T extends Certification>(draft: Draft<T>): T {
  const { proof_authority = 'native_two_seed', ...rest } = draft;
  const proved = draft.physical_certificate === 'certified_optimal' || draft.physical_certificate === 'certified_infeasible';
  return (proved ? { ...rest, proof_authority } : rest) as unknown as T;
}
