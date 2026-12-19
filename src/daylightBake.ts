// Coarse precomputed sky-diffuse factors derived from the Guangzhou CSWD
// typical year (seasonal mean diffuse horizontal irradiance normalized to
// spring).  Sun position and direct shadows remain real-time; these factors
// only drive the soft interior daylight fill so the cutaway views read like
// an eye-adapted interior instead of a dark direct-light study.
export const daylightBake = {
  spring: 1,
  summer: 1.105,
  autumn: 1.093,
  winter: .801,
} as const
