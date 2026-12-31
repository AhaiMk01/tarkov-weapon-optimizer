/**
 * How many rounds a gun holds in its chambers, by gun id, for the guns where the magazine data does not say it. Every other gun holds one round besides a
 * box, tube, drum or belt, and none besides a cylinder (`loadedGun.ts`). A new open-bolt gun, and a new gun without a magazine, needs a line here.
 */
export const CHAMBERS: Readonly<Record<string, number>> = {
  // Open bolt: a round is chambered only as it is fired.
  '5ea03f7400685063ec28bfa8': 0, // PPSh-41
  '6513ef33e06849f06c0957ca': 0, // RPD
  '65268d8ecb944ff1e90ea385': 0, // RPDN
  '65fb023261d5829b2d090755': 0, // M60E4
  '661ceb1b9311543c7104149b': 0, // M60E6
  '661cec09b2c6356b4d0c7a36': 0, // M60E6 FDE
  '66992b349950f5f4cd06029f': 0, // UZI
  '66ffa9b66e19cc902401c5e8': 0, // AA-12 Gen 1
  '67124dcfa3541f2a1f0e788b': 0, // AA-12 Gen 2
  // No magazine: the barrels are the only place for a round.
  '5580223e4bdc2d1c128b457f': 2, // MP-43-1C
  '64748cb8de82c85eaf0a273a': 2, // MP-43 sawed-off
  '61f7c9e189e6fb1a5e3ea78d': 1, // MP-18
  '5e81ebcd8e146c7080625e15': 1, // FN40GL
  '620109578d82e67e7911abf2': 1, // SP-81
};
