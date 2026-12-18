import shapes from './shapes'
import { pitchfork, schiffPitchfork, modifiedSchiffPitchfork, insidePitchfork } from './pitchfork'
import { longPosition, shortPosition } from './position'
import { priceRange, dateRange, datePriceRange, measureTool, infoLine } from './measure'
import segment from './segment'
import { text, note, callout, priceLabel, priceNote, pin, table, comment, signpost, flagMark } from './annotation'
import { brush, highlighter } from './brush'
import advancedOverlays from './advanced'
import derivedOverlays from './derived'
import lineOverlays from './lines'
import fibGannOverlays from './fibGann'
import patternOverlays from './patterns'
import projectionOverlays from './projection'
import arrowShapeOverlays from './arrowsShapes'

export default [
  ...shapes,
  longPosition, shortPosition,
  priceRange, dateRange, datePriceRange, measureTool, infoLine,
  text, note, callout, priceLabel, priceNote, pin, table, comment, signpost, flagMark,
  segment, brush, highlighter,
  pitchfork, schiffPitchfork, modifiedSchiffPitchfork, insidePitchfork,
  ...lineOverlays,
  ...fibGannOverlays,
  ...patternOverlays,
  ...projectionOverlays,
  ...arrowShapeOverlays,
  ...advancedOverlays,
  ...derivedOverlays
]
