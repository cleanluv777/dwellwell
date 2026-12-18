import guangzhouClimateData from './guangzhouClimate.json' with { type: 'json' }

// Conservative sensitivity ranges for the illustrative residential temperature
// model.  They are not statistical confidence intervals.  The ranges are kept
// intentionally modest so the 2D temperature layer can show when a room is
// safely inside, safely outside, or close to the 18–26 °C control band.
//
// Reference points for future calibration:
// - GB 50176-2016, 民用建筑热工设计规范: envelope and window thermal parameters
// - ASHRAE Global Thermal Comfort Database II / Chinese thermal comfort surveys:
//   broad comfort-band checks
// - CN-OBEE Beijing apartment dataset: room temperatures, windows, occupancy,
//   split AC and appliance use over one year
// - Chinese residential AC behavior studies: thermostat/setpoint ranges
export const comfortBand = { min: 18, max: 26 } as const

export type ComfortStatus = 'comfortable' | 'edge' | 'cold' | 'hot'

export const comfortLabels: Record<ComfortStatus, string> = {
  comfortable: '舒适',
  edge: '临界',
  cold: '偏冷',
  hot: '偏热',
}

export function comfortStatus(range: readonly [number, number]): ComfortStatus {
  const [low, high] = range
  if (high < comfortBand.min) return 'cold'
  if (low > comfortBand.max) return 'hot'
  if (low >= comfortBand.min && high <= comfortBand.max) return 'comfortable'
  return 'edge'
}

export function formatTemperatureRange(range: readonly [number, number], unit = '°C'): string {
  return Math.round(range[0]) + '–' + Math.round(range[1]) + unit
}

export interface TemperatureVariant {
  base: number
  vent: number
  solar: number
  load: number
}

export const temperatureIdentity: TemperatureVariant = {
  base: 0, vent: 1, solar: 1, load: 1,
}

// Base-room assumptions still use the project's design values.  These ranges
// represent uncertainty from uncalibrated envelope, ventilation, solar, AC and
// internal-gain parameters; they should be replaced by measured/standard
// values as the data layer is refined.
export const temperatureUncertainty = {
  base: 1.0,
  vent: .20,
  solar: .30,
  load: .25,
} as const

export const temperatureVariants: TemperatureVariant[] = ([-1, 1] as const)
  .flatMap(base => ([-1, 1] as const)
    .flatMap(vent => ([-1, 1] as const)
      .flatMap(solar => ([-1, 1] as const)
        .map(load => ({
          base: base * temperatureUncertainty.base,
          vent: 1 + vent * temperatureUncertainty.vent,
          solar: 1 + solar * temperatureUncertainty.solar,
          load: 1 + load * temperatureUncertainty.load,
        })))))

export const temperatureRangeNote = '标签显示参数灵敏度范围，不是统计置信区间；18–26°C 是当前控制带。边框颜色：舒适、临界、偏冷、偏热。'

export const guangzhouClimate = guangzhouClimateData

const climate = guangzhouClimateData
const band = climate.annual.bandHours
const total = climate.hours
const month = (n: number) => climate.monthly[n - 1].meanTemp.toFixed(1)
export const climateReference = '广州 CSWD 典型年：年均 ' + climate.annual.meanTemp.toFixed(1)
  + '°C，1 月 ' + month(1) + '°C，7 月 ' + month(7) + '°C；室外 <18/18–26/>26°C 分别为 '
  + (band.cold / total * 100).toFixed(1) + '%/'
  + (band.comfortable / total * 100).toFixed(1) + '%/'
  + (band.hot / total * 100).toFixed(1) + '% 小时。'

export const standardReference = '围护结构参数范围参考 GB 50176-2016 / JGJ 75-2012 夏热冬暖地区典型假设：外墙 U 0.7–1.5、外窗 U 2.0–4.0 W/m²K、SHGC 0.35–0.65、ACH 0.3–0.8 h⁻¹。'

// Typical Guangzhou hot-summer/warm-winter residential assumptions.  These
// are reference ranges used for sensitivity checks; room geometry and actual
// constructions still need to be supplied for a calibrated baseline.
export const gb50176Assumptions = {
  wallU: [0.7, 1.5],
  windowU: [2.0, 4.0],
  shgc: [0.35, 0.65],
  ach: [0.3, 0.8],
  note: 'GB 50176-2016 / JGJ 75-2012 hot-summer warm-winter typical ranges; treated as assumptions, not measured values.',
} as const
