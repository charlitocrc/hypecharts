export interface IndicatorParamConfig {
  paramNameKey: string
  precision: number
  min: number
  max?: number
  default?: number
  optional?: boolean
  styleKey?: string
  options?: string[]
}

const int = (paramNameKey: string, def?: number, min = 1, max?: number): IndicatorParamConfig =>
  ({ paramNameKey, precision: 0, min, ...(max !== undefined ? { max } : {}), ...(def !== undefined ? { default: def } : {}) })
const dec = (paramNameKey: string, def?: number, min = 0.01, max?: number, optional?: boolean): IndicatorParamConfig =>
  ({ paramNameKey, precision: 2, min, ...(max !== undefined ? { max } : {}), ...(def !== undefined ? { default: def } : {}), ...(optional ? { optional: true } : {}) })
const sel = (paramNameKey: string, options: string[], def = 0): IndicatorParamConfig =>
  ({ paramNameKey, precision: 0, min: 0, max: options.length - 1, default: def, options })
const pct = (k: string, v: number) => dec(k, v, 0)
const per = (def: number, min = 1) => [int('period', def, min)]
const fastSlow = (f: number, s: number, sig?: number) =>
  [int('fast_period', f), int('slow_period', s), ...(sig !== undefined ? [int('signal_period', sig)] : [])]
const lines = (defs: number[], total = 5): IndicatorParamConfig[] =>
  Array.from({ length: total }, (_, i) => ({
    paramNameKey: `line_${i + 1}_period`, precision: 0, min: 1,
    ...(defs[i] !== undefined ? { default: defs[i] } : { optional: true }),
    styleKey: `lines[${i}].color`
  }))
const empty = (keys: string): Record<string, IndicatorParamConfig[]> =>
  Object.fromEntries(keys.split(' ').map(k => [k, []]))

const ON_OFF = ['pattern_off', 'pattern_on']
const IN_PROG = sel('pattern_in_progress', ON_OFF)
const PAT_DISP = [
  sel('pattern_show', ['pattern_show_all', 'pattern_show_awaiting_reached', 'pattern_show_awaiting', 'pattern_show_last_awaiting']),
  sel('pattern_targets', ['pattern_show_all', 'pattern_show_awaiting', 'pattern_show_awaiting_reached', 'pattern_targets_none']),
  IN_PROG
]
const FAILED = sel('pattern_failed', ['pattern_failed_show', 'pattern_failed_hide'])
const pat = (...mid: IndicatorParamConfig[]) => [...PAT_DISP, ...mid, FAILED]
const DOUBLE = pat(pct('pattern_trend_height', 50), sel('pattern_second_extreme', ['pattern_second_both', 'pattern_second_higher', 'pattern_second_lower']), pct('pattern_deviation', 10))
const TRIPLE = pat(pct('pattern_trend_height', 50), pct('pattern_extremes', 10), pct('pattern_intermediate', 25))
const HS = pat(pct('pattern_trend_height', 50))
const FLAG = pat(pct('pattern_deviation', 25), pct('pattern_max_rollback', 50))
const PENNANT = pat(pct('pattern_max_rollback', 50))
const WEDGE = pat(pct('pattern_width_ratio', 30))
const CUP = pat(pct('pattern_deviation', 10), pct('pattern_handle_rollback', 33), pct('pattern_cup_rollback', 0))
const CROSS = lines([9, 21], 2)
const VOL_PROF = (w: number): IndicatorParamConfig[] => [
  int('row_count', 24, 1, 200), int('value_area_percent', 70, 1, 100), int('width_percent', w, 1, 100),
  sel('profile_volume_mode', ['profile_total', 'profile_up_down']),
  sel('profile_show_poc', ON_OFF, 1), sel('profile_show_va', ON_OFF, 1), sel('profile_extend', ON_OFF, 0)
]

const data: Record<string, IndicatorParamConfig[]> = {
  ...empty('ADL TYP MED RVGI PIVOT PVT COMPARE GMMA MA_RIBBON TWAP NVI PVI PERFORMANCE CVD ABB ABBR DCC DOJI DSB DSBR DTSG DFDJ ENGB ENGBR EDJS EVST FTM3 FWIN GRDJ HAMR HGMR HRMB HRMBR HRXB HRXBR IVHM KIKB KIKBR LLS LUS MZBW MZBB MDJS MOST ONNK PIER RTM3 RWIN SHST SPTW SPTB TBC TWS TJSTB TJSTBR TWB TWT UTSG'),
  CPALL: pat(), CPBFLAG: FLAG, CPBRFLAG: FLAG, CPBPEN: PENNANT, CPBRPEN: PENNANT,
  CPDT: DOUBLE, CPDB: DOUBLE, CPTT: TRIPLE, CPTB: TRIPLE, CPHS: HS, CPIHS: HS,
  CPRW: WEDGE, CPFW: WEDGE, CPTRI: pat(pct('pattern_deviation', 20)), CPRECT: pat(pct('pattern_deviation', 10)),
  CPCUP: CUP, CPICUP: CUP,
  CPEW: [sel('pattern_invert', ON_OFF), sel('pattern_length_type', ['pattern_length_absolute', 'pattern_length_percent']), IN_PROG],
  ALLIGATOR: [int('jaw_period', 13), int('jaw_shift', 8, 0), int('teeth_period', 8), int('teeth_shift', 5, 0), int('lips_period', 5), int('lips_shift', 3, 0)],
  AROON: per(14), CMF: per(20), DEMA: per(9), EFI: per(13), MFI: per(14), CHOP: per(14, 2),
  FISHER: per(9), STDDEV: per(20), DPO: per(21), MCGINLEY: per(14), LSMA: per(25, 2), LRSLOPE: per(25, 2),
  UI: per(14), CMO: per(20, 2), HV: per(20, 2), TEMA: per(9), VORTEX: per(14), ATR: per(14),
  DC: per(20), BRAR: per(26), CCI: per(20), HMA: per(9), VWMA: per(20), WMA: per(9),
  BBP: per(13), BOP: per(1), RVOL: per(20), ADR: per(14),
  MA_HAMMING: per(9), MA_CHANNEL: per(20), MAJORITY_RULE: per(14), RCI: per(9, 2),
  TREND_STRENGTH: per(14, 2), STD_ERR: per(21, 3), SPECIAL_K: per(9), TECH_RATINGS: per(14),
  CHAIKIN: fastSlow(3, 10), PPO: fastSlow(12, 26), VO: fastSlow(5, 10), KVO: fastSlow(34, 55, 13),
  SMIE: fastSlow(13, 25, 5), AO: fastSlow(5, 34), MACD: fastSlow(12, 26, 9), PIVOTHL: fastSlow(10, 10),
  AC: fastSlow(5, 34, 5), PMO: fastSlow(35, 20, 10), PVO: fastSlow(12, 26, 9),
  ENV: [int('period', 20), dec('deviation_percent', 10)],
  LRC: [int('period', 100, 2), dec('standard_deviation', 2)],
  KAMA: [int('period', 10), int('fast_period', 2), int('slow_period', 30)],
  CE: [int('atr_period', 22), dec('multiplier', 3)],
  BBW: [int('period', 20), dec('standard_deviation', 2), int('lookback_period', 125)],
  BBB: [int('period', 20), dec('standard_deviation', 2, 1)],
  BOLL: [int('period', 20), dec('standard_deviation', 2, 1)],
  MACROSS: CROSS, MAEMACROSS: CROSS, EMACROSS: CROSS,
  COPPOCK: [int('roc_length_1', 14), int('roc_length_2', 11), int('wma_period', 10)],
  KST: [int('roc_1_period', 10), int('roc_2_period', 15), int('roc_3_period', 20), int('roc_4_period', 30), int('smoothing_1_period', 10), int('smoothing_2_period', 10), int('smoothing_3_period', 10), int('smoothing_4_period', 15), int('signal_period', 9)],
  ALMA: [int('period', 9), dec('offset', 0.85, 0, 1), dec('sigma', 6)],
  ZIGZAG: [int('pivot_legs', 12), dec('deviation_percent', 5)],
  FRACTAL: [int('bars_per_side', 2)], W52: [int('weeks', 52)],
  CHAVOL: [int('ema_period', 10), int('lookback_period', 10)],
  RVI: [int('period', 10, 2), int('smoothing_period', 14)],
  C2C: [int('period', 10, 2), int('bars_per_year', 252)],
  C2CZT: [int('period', 10, 2), int('bars_per_year', 252)],
  VOHLC: [int('period', 10), int('bars_per_year', 252)],
  VSTOP: [int('atr_period', 20), dec('multiplier', 2)],
  CKS: [int('period', 10), int('offset', 9), dec('multiplier', 1)],
  CRSI: [int('rsi_period', 3), int('streak_period', 2), int('percentrank_period', 100)],
  SMI: [int('period', 10), int('smoothing_period', 3), int('signal_period', 5)],
  MASS: [int('ema_period', 9), int('sum_period', 25)],
  VRVP: VOL_PROF(30), SVP: VOL_PROF(70),
  STOCH: [int('stochastic_period', 14), int('k_smoothing', 1), int('d_smoothing', 3)],
  TSI: [int('long_period', 25), int('short_period', 13), int('signal_period', 13)],
  UO: [int('short_period', 7), int('middle_period', 14), int('long_period', 28)],
  BIAS: lines([6, 12, 24]), EMA: lines([6, 12, 20]), MA: lines([5, 10, 30, 60]),
  RSI: lines([6, 12, 24]), VOL: lines([5, 10, 20]), WR: lines([6, 10, 14]),
  BBI: [int('line_1_period', 3), int('line_2_period', 6), int('line_3_period', 12), int('line_4_period', 24)],
  CR: [int('period', 26), int('line_1_period', 10), int('line_2_period', 20), int('line_3_period', 40), int('line_4_period', 60)],
  DMA: [int('short_period', 10), int('long_period', 50), int('signal_period', 10)],
  DMI: [int('period', 14), int('adx_smoothing', 6)],
  EMV: [int('period', 14), int('signal_period', 9)],
  ICHIMOKU: [int('conversion_period', 9), int('base_period', 26), int('span_b_period', 52), int('displacement', 26)],
  KC: [int('ema_period', 20), int('atr_period', 10), dec('multiplier', 2)],
  MTM: [int('period', 12), int('signal_period', 6)],
  OBV: [int('signal_period', 30)],
  PSY: [int('period', 12), int('signal_period', 6)],
  ROC: [int('period', 12), int('signal_period', 6)],
  SMA: [int('period', 12), int('weight', 2)],
  KDJ: [int('stochastic_period', 9), int('k_smoothing', 3), int('d_smoothing', 3)],
  SAR: [int('sar_start', 2), int('sar_increment', 2), int('sar_maximum', 20)],
  STOCHRSI: [int('rsi_period', 14), int('stochastic_period', 14), int('k_smoothing', 3), int('d_smoothing', 3)],
  SUPERTREND: [int('atr_period', 10), dec('multiplier', 3)],
  TRIX: [int('period', 12), int('signal_period', 9)],
  VWAP: [sel('anchor_period', ['session', 'week', 'month', 'quarter', 'year']), dec('band_1_multiplier', 1, 0.01, undefined, true), dec('band_2_multiplier', undefined, 0.01, undefined, true), dec('band_3_multiplier', undefined, 0.01, undefined, true)],
  VR: [int('period', 26), int('signal_period', 6)],
  VWAPBANDS: [dec('band_1_multiplier', 1), dec('band_2_multiplier', 2)],
  SEB: [int('period', 21, 3), dec('multiplier', 2)],
  FVG: [dec('deviation_percent', 0, 0), int('period', 30, 1, 100)],
  SQZMOM: [int('period', 20), dec('standard_deviation', 2), int('atr_period', 20), dec('multiplier', 1.5)],
  RSIDIV: [int('period', 14), int('fast_period', 5), int('slow_period', 5)],
  BBTREND: [int('fast_period', 20), int('slow_period', 50), dec('standard_deviation', 2)],
  CHOP_ZONE: [int('period', 30), int('slow_period', 34)],
  ASI: [dec('multiplier', 10)],
  WOODIES_CCI: [int('period', 14), int('fast_period', 6)]
}

export default data
