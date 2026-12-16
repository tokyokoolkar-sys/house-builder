// v36 (SPEC v36 rule 2): a pattern's rules applied to one copy. Pure: no React, no three.
import { FACADE_PATTERN } from '../../../core/constants'
import type { FacadeRule } from '../../../core/types'
import { driverValue, ease, type DriverFace } from './drivers'

/** What the rules make of one copy: its push (metres), turn and tilt (degrees), scale, shade and open ratio. */
export interface RuleResult {
  push: number
  turn: number
  tilt: number
  /** 1 when no rule sizes it */
  scale: number
  /** darker (−) or lighter (+), a fraction; 0 when no rule shades it */
  shade: number
  /** a panel's open ratio; null when no rule sets it (each panel keeps its own) */
  open: number | null
  /** a rule drops the copy */
  omit: boolean
}

const within = (value: number, range: { min: number; max: number }) => Math.min(range.max, Math.max(range.min, value))

/**
 * Every rule at (x, y), in order (SPEC v36 rule 2): each maps its driver's value through its ease to min..max, and
 * two rules on one property add (sizes add their change from 1, so one rule of 1.2 and one of 1.1 make 1.3); omit
 * drops the copy where its eased value is at least a half. Each sum is held within its property's limits.
 */
export function applyRules(rules: readonly FacadeRule[], x: number, y: number, face: DriverFace): RuleResult {
  const result: RuleResult = { push: 0, turn: 0, tilt: 0, scale: 1, shade: 0, open: null, omit: false }
  for (const rule of rules) {
    const t = ease(rule.ease, driverValue(rule.driver, x, y, face))
    if (rule.property === 'omit') {
      if (t >= 0.5) result.omit = true
      continue
    }
    const value = rule.min + (rule.max - rule.min) * t
    if (rule.property === 'size') result.scale += value - 1
    else if (rule.property === 'open') result.open = (result.open ?? 0) + value
    else result[rule.property] += value
  }
  const limits = FACADE_PATTERN.rule
  result.push = within(result.push, limits.push)
  result.turn = within(result.turn, limits.turn)
  result.tilt = within(result.tilt, limits.tilt)
  result.scale = within(result.scale, limits.size)
  result.shade = within(result.shade, limits.shade)
  if (result.open !== null) result.open = within(result.open, limits.open)
  return result
}
