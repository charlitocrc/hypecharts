import type { Component } from 'solid-js'
import type { SelectDataSourceItem } from '../../../component'
import i18n from '../../../i18n'
import { mapping } from './svg'

export { mapping }

export const createSingleLineOptions = (locale: string): SelectDataSourceItem[] => [
  { key: 'segment', text: i18n('segment', locale) },
  { key: 'rayLine', text: i18n('ray_line', locale) },
  { key: 'infoLine', text: i18n('info_line', locale) },
  { key: 'straightLine', text: i18n('straight_line', locale) },
  { key: 'trendAngle', text: i18n('trend_angle', locale) },
  { key: 'horizontalStraightLine', text: i18n('horizontal_straight_line', locale) },
  { key: 'horizontalRayLine', text: i18n('horizontal_ray_line', locale) },
  { key: 'horizontalSegment', text: i18n('horizontal_segment', locale) },
  { key: 'verticalStraightLine', text: i18n('vertical_straight_line', locale) },
  { key: 'verticalRayLine', text: i18n('vertical_ray_line', locale) },
  { key: 'verticalSegment', text: i18n('vertical_segment', locale) },
  { key: 'crossLine', text: i18n('cross_line', locale) },
  { key: 'arrow', text: i18n('arrow', locale) },
  { key: 'priceLine', text: i18n('price_line', locale) }
]

export const createMoreLineOptions = (locale: string): SelectDataSourceItem[] => [
  { key: 'parallelChannel', text: i18n('parallel_channel', locale) },
  { key: 'regressionChannel', text: i18n('regression_channel', locale) },
  { key: 'flatTopBottom', text: i18n('flat_top_bottom', locale) },
  { key: 'disjointChannel', text: i18n('disjoint_channel', locale) },
  { key: 'priceChannelLine', text: i18n('price_channel_line', locale) },
  { key: 'parallelStraightLine', text: i18n('parallel_straight_line', locale) },
  { key: 'pitchfork', text: i18n('pitchfork', locale) },
  { key: 'schiffPitchfork', text: i18n('schiff_pitchfork', locale) },
  { key: 'modifiedSchiffPitchfork', text: i18n('modified_schiff_pitchfork', locale) },
  { key: 'insidePitchfork', text: i18n('inside_pitchfork', locale) }
]

export const createPolygonOptions = (locale: string): SelectDataSourceItem[] => [
  { key: 'rect', text: i18n('rect', locale) },
  { key: 'rotatedRect', text: i18n('rotated_rect', locale) },
  { key: 'path', text: i18n('path', locale) },
  { key: 'circle', text: i18n('circle', locale) },
  { key: 'ellipse', text: i18n('ellipse', locale) },
  { key: 'polyline', text: i18n('polyline', locale) },
  { key: 'triangle', text: i18n('triangle', locale) },
  { key: 'parallelogram', text: i18n('parallelogram', locale) },
  { key: 'arc', text: i18n('arc', locale) },
  { key: 'curve', text: i18n('curve', locale) },
  { key: 'doubleCurve', text: i18n('double_curve', locale) }
]

export const createFibonacciOptions = (locale: string): SelectDataSourceItem[] => [
  { key: 'fibonacciLine', text: i18n('fibonacci_line', locale) },
  { key: 'fibonacciSegment', text: i18n('fibonacci_segment', locale) },
  { key: 'fibonacciExtension', text: i18n('fibonacci_extension', locale) },
  { key: 'fibonacciChannel', text: i18n('fibonacci_channel', locale) },
  { key: 'fibonacciTimeZone', text: i18n('fibonacci_time_zone', locale) },
  { key: 'fibonacciSpeedResistanceFan', text: i18n('fibonacci_speed_resistance_fan', locale) },
  { key: 'trendBasedFibTime', text: i18n('trend_based_fib_time', locale) },
  { key: 'fibonacciCircle', text: i18n('fibonacci_circle', locale) },
  { key: 'fibonacciSpiral', text: i18n('fibonacci_spiral', locale) },
  { key: 'fibSpeedResistanceArcs', text: i18n('fib_speed_resistance_arcs', locale) },
  { key: 'fibWedge', text: i18n('fib_wedge', locale) },
  { key: 'pitchfan', text: i18n('pitchfan', locale) },
  { key: 'gannBox', text: i18n('gann_box', locale) },
  { key: 'gannSquareFixed', text: i18n('gann_square_fixed', locale) },
  { key: 'gannSquare', text: i18n('gann_square', locale) },
  { key: 'gannFan', text: i18n('gann_fan', locale) }
]

export const createWaveOptions = (locale: string): SelectDataSourceItem[] => [
  { key: 'xabcd', text: i18n('xabcd', locale) },
  { key: 'cypherPattern', text: i18n('cypher_pattern', locale) },
  { key: 'headAndShoulders', text: i18n('head_and_shoulders', locale) },
  { key: 'abcd', text: i18n('abcd', locale) },
  { key: 'trianglePattern', text: i18n('triangle_pattern', locale) },
  { key: 'threeDrives', text: i18n('three_drives', locale) },
  { key: 'elliottImpulse', text: i18n('elliott_impulse', locale) },
  { key: 'elliottCorrection', text: i18n('elliott_correction', locale) },
  { key: 'elliottTriangle', text: i18n('elliott_triangle', locale) },
  { key: 'elliottDoubleCombo', text: i18n('elliott_double_combo', locale) },
  { key: 'elliottTripleCombo', text: i18n('elliott_triple_combo', locale) },
  { key: 'cyclicLines', text: i18n('cyclic_lines', locale) },
  { key: 'timeCycles', text: i18n('time_cycles', locale) },
  { key: 'sineLine', text: i18n('sine_line', locale) },
  { key: 'threeWaves', text: i18n('three_waves', locale) },
  { key: 'fiveWaves', text: i18n('five_waves', locale) },
  { key: 'eightWaves', text: i18n('eight_waves', locale) },
  { key: 'anyWaves', text: i18n('any_waves', locale) }
]

export const createForecastOptions = (locale: string): SelectDataSourceItem[] => [
  { key: 'longPosition', text: i18n('long_position', locale) },
  { key: 'shortPosition', text: i18n('short_position', locale) },
  { key: 'forecast', text: i18n('forecast', locale) },
  { key: 'barsPattern', text: i18n('bars_pattern', locale) },
  { key: 'ghostFeed', text: i18n('ghost_feed', locale) },
  { key: 'projection', text: i18n('projection', locale) },
  { key: 'anchoredVwap', text: i18n('anchored_vwap', locale) },
  { key: 'fixedRangeVolumeProfile', text: i18n('fixed_range_volume_profile', locale) },
  { key: 'anchoredVolumeProfile', text: i18n('anchored_volume_profile', locale) },
  { key: 'priceRange', text: i18n('price_range', locale) },
  { key: 'dateRange', text: i18n('date_range', locale) },
  { key: 'datePriceRange', text: i18n('date_price_range', locale) },
  { key: 'measure', text: i18n('measure', locale) }
]

export const createAnnotationOptions = (locale: string): SelectDataSourceItem[] => [
  { key: 'text', text: i18n('text', locale) },
  { key: 'note', text: i18n('note', locale) },
  { key: 'priceNote', text: i18n('price_note', locale) },
  { key: 'pin', text: i18n('pin', locale) },
  { key: 'table', text: i18n('table', locale) },
  { key: 'callout', text: i18n('callout', locale) },
  { key: 'comment', text: i18n('comment', locale) },
  { key: 'priceLabel', text: i18n('price_label', locale) },
  { key: 'signpost', text: i18n('signpost', locale) },
  { key: 'flagMark', text: i18n('flag_mark', locale) }
]

export const createBrushOptions = (locale: string): SelectDataSourceItem[] => [
  { key: 'brush', text: i18n('brush', locale) },
  { key: 'highlighter', text: i18n('highlighter', locale) },
  { key: 'arrowMarker', text: i18n('arrow_marker', locale) },
  { key: 'arrowMarkUp', text: i18n('arrow_mark_up', locale) },
  { key: 'arrowMarkDown', text: i18n('arrow_mark_down', locale) }
]

export function createMagnetOptions (locale: string): SelectDataSourceItem[] {
  return [
    { key: 'weak_magnet', text: i18n('weak_magnet', locale) },
    { key: 'strong_magnet', text: i18n('strong_magnet', locale) }
  ]
}

export const Icon: Component<{ class?: string; name: string }> = props => mapping[props.name](props.class)
