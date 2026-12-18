// The facade layer's card edits (SPEC v16 rule 12): one undo step per change, on one side of one wall.
import { FACADE } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { patternLimits } from '../../core/facadePattern'
import { facadeLimits } from '../../core/openingShape'
import { useHouse } from '../../core/store'
import type { Facade, FacadeDriver, FacadeDriverKind, FacadeKind, FacadePattern, FacadeRule, FacadeRuleProperty, Id, Side, Wall } from '../../core/types'
import { untextured } from '../catalog/catalogRules'
import { hostLayer, type PatternHost } from './card/patternHost'
import { presetNamed } from './card/presets'

/** The numbers a card types, and the undo label each change is committed under. */
export type FacadeNumber = 'gap' | 'depth' | 'size' | 'spacing'
export const FACADE_NUMBER_LABELS: Record<FacadeNumber, string> = { gap: 'Facade gap', depth: 'Facade depth', size: 'Facade size', spacing: 'Facade spacing' }

/** A step of the − / + buttons, metres. */
export const FACADE_STEP = 0.01

const LOUVRES: readonly FacadeKind[] = ['louvreV', 'louvreH']
export const isLouvre = (kind: FacadeKind): boolean => LOUVRES.includes(kind)

/** A new layer of this kind: the defaults of FACADE and the finish of a default opening frame (classic). */
export function newFacade(kind: FacadeKind): Facade {
  return {
    kind,
    gap: FACADE.gap.default,
    depth: FACADE.depth.default,
    size: FACADE.size.default,
    spacing: FACADE.spacing.default,
    finish: DEFAULT_FINISH.frame('classic'),
  }
}

const roundMillimetre = (metres: number) => Math.round(metres * 1000) / 1000

/**
 * Picks a kind for a side's layer; null takes the layer away. Between the old kinds the layer's numbers and finish stay;
 * from a pattern (or none) the kind starts with its own defaults.
 */
export function setFacadeKind(wallId: Id, side: Side, kind: FacadeKind | null): boolean {
  const { doc, commit } = useHouse.getState()
  const wall = doc.walls[wallId]
  if (!wall) return false
  const current = wall.facade?.[side]
  if (kind === null ? !current : current?.kind === kind) return false
  commit('Facade', (draft) => {
    const target = draft.walls[wallId]
    if (kind === null) {
      delete target.facade?.[side]
      if (target.facade && !Object.keys(target.facade).length) delete target.facade
      return
    }
    const made = current && current.kind !== 'pattern' ? { ...current, kind } : newFacade(kind)
    // v40 (SPEC v40 rule 5): a screen or a pattern draws its kind and its card has no Texture row, so it drops the texture.
    if (kind === 'screen' || kind === 'pattern') made.finish = untextured(made.finish)
    target.facade = { ...target.facade, [side]: facadeLimits(made) }
  })
  return true
}

/** Sets one of a layer's numbers, pulled into its limits. No commit when it is already so. */
export function setFacadeNumber(wallId: Id, side: Side, key: FacadeNumber, value: number): boolean {
  const current = useHouse.getState().doc.walls[wallId]?.facade?.[side]
  if (!current || !Number.isFinite(value)) return false
  const next = facadeLimits({ ...current, [key]: roundMillimetre(value) })
  if (next[key] === current[key] && next.size === current.size) return false
  useHouse.getState().commit(FACADE_NUMBER_LABELS[key], (draft) => {
    const target = draft.walls[wallId]
    if (target?.facade?.[side]) target.facade[side] = next
  })
  return true
}

/** One step of a number, held within its limits. */
export function stepFacade(wallId: Id, side: Side, key: FacadeNumber, direction: 1 | -1): boolean {
  const current = useHouse.getState().doc.walls[wallId]?.facade?.[side]
  return current ? setFacadeNumber(wallId, side, key, current[key] + direction * FACADE_STEP) : false
}

/** Turns "over openings" on or off for a louvred layer. No commit when it is already so, or the kind is not louvres. */
export function setFacadeOverOpenings(wallId: Id, side: Side, on: boolean): boolean {
  const current = useHouse.getState().doc.walls[wallId]?.facade?.[side]
  if (!current || !isLouvre(current.kind) || (current.overOpenings === true) === on) return false
  useHouse.getState().commit('Facade over openings', (draft) => {
    const target = draft.walls[wallId]?.facade?.[side]
    if (target && on) target.overOpenings = true
    else if (target) delete target.overOpenings
  })
  return true
}

/** The layer on one side of a wall, if it has one. */
export const facadeOf = (wall: Wall | undefined, side: Side): Facade | undefined => wall?.facade?.[side]

// v36 (SPEC v36 rules 10 and 11): the pattern card's edits. Each is one commit, so one undo step; the changes
// themselves are pure (a pattern in, a pattern out) and pulled into their limits before they are committed.

/** Picks a preset by name for a side's layer (rule 10): an old kind as setFacadeKind does, a pattern as a whole new layer. */
export function setFacadePreset(wallId: Id, side: Side, name: string): boolean {
  const preset = presetNamed(name)
  if (!preset) return false
  if ('old' in preset) return setFacadeKind(wallId, side, preset.old)
  const { doc, commit } = useHouse.getState()
  const wall = doc.walls[wallId]
  if (!wall) return false
  const made = facadeLimits(preset.make())
  // v38 (SPEC v38 rule 23): a preset picked on a wrapped face stays wrapped (and goes to every face of the wrap).
  const wrap = wall.facade?.[side]?.wrap
  const next = wrap && made.kind === 'pattern' ? { ...made, wrap } : made
  if (JSON.stringify(wall.facade?.[side]) === JSON.stringify(next)) return false
  commit(`Facade: ${preset.name}`, (draft) => {
    const target = draft.walls[wallId]
    target.facade = { ...target.facade, [side]: next }
  })
  return true
}

/**
 * v36 (SPEC v36 rule 14): picks a pattern preset for a screen railing, one undo step "Facade: <name>". The old kinds
 * need a wall (their members hang off it), so a screen takes only patterns: false, and no commit, for any other.
 */
export function setScreenPreset(railingId: Id, name: string): boolean {
  const preset = presetNamed(name)
  const { doc, commit } = useHouse.getState()
  const railing = doc.railings[railingId]
  if (!preset || 'old' in preset || railing?.kind !== 'screen') return false
  const next = facadeLimits(preset.make())
  if (JSON.stringify(railing.facade) === JSON.stringify(next)) return false
  commit(`Facade: ${preset.name}`, (draft) => void (draft.railings[railingId].facade = next))
  return true
}

/** Picks a preset for a host's layer: a wall side's as setFacadePreset does, a screen's as setScreenPreset. */
export const setHostPreset = (host: PatternHost, name: string): boolean =>
  host.kind === 'wall' ? setFacadePreset(host.wallId, host.side, name) : setScreenPreset(host.railingId, name)

/** A change to a pattern: the pattern as it is in, the pattern it becomes out (or the same object for none). */
export type PatternChange = (pattern: FacadePattern) => FacadePattern

/**
 * Applies a change to a host's pattern (a wall side's, or v36 a screen's) under one undo label, pulled into its limits
 * (SPEC v36 rule 3). False, and no commit, when the host has no pattern or the change changes nothing.
 */
export function editPattern(host: PatternHost, label: string, change: PatternChange): boolean {
  const { doc, commit } = useHouse.getState()
  const current = hostLayer(doc, host)?.pattern
  if (!current) return false
  const next = patternLimits(change(structuredClone(current)))
  if (JSON.stringify(next) === JSON.stringify(current)) return false
  commit(label, (draft) => {
    const target = hostLayer(draft, host)
    if (target?.kind === 'pattern') target.pattern = next
  })
  return true
}

/** The layout numbers a card types (rule 11). */
export type PatternNumber = 'countX' | 'countY' | 'jointX' | 'jointY' | 'rowOffset' | 'colOffset' | 'offsetX' | 'offsetY'
export const PATTERN_NUMBER_LABELS: Record<PatternNumber, string> = {
  countX: 'Facade count across',
  countY: 'Facade count up',
  jointX: 'Facade joint across',
  jointY: 'Facade joint up',
  rowOffset: 'Facade row offset',
  colOffset: 'Facade column offset',
  offsetX: 'Facade offset across',
  offsetY: 'Facade offset up',
}

export const withNumber =
  (key: PatternNumber, value: number): PatternChange =>
  (pattern) =>
    Number.isFinite(value) ? { ...pattern, [key]: key === 'rowOffset' || key === 'colOffset' ? value : roundMillimetre(value) } : pattern

export const withFit =
  (fit: FacadePattern['fit']): PatternChange =>
  (pattern) => ({ ...pattern, fit })

export const withAtOpenings =
  (atOpenings: FacadePattern['atOpenings']): PatternChange =>
  (pattern) => ({ ...pattern, atOpenings })

export type PatternBand = NonNullable<FacadePattern['band']>

/** The band set, or taken away (the whole face) with null. Its numbers are rounded to a millimetre. */
export const withBand =
  (band: PatternBand | null): PatternChange =>
  (pattern) => {
    const rest = { ...pattern }
    delete rest.band
    if (!band) return rest
    const r = roundMillimetre
    return { ...rest, band: { x0: r(band.x0), x1: r(band.x1), y0: r(band.y0), y1: r(band.y1) } }
  }

/** One edge of the band moved to a value, the others kept. */
export const withBandEdge =
  (edge: keyof PatternBand, value: number): PatternChange =>
  (pattern) =>
    pattern.band && Number.isFinite(value) ? withBand({ ...pattern.band, [edge]: value })(pattern) : pattern

/** A face's size, for new bands and drivers placed on it. */
export interface FaceSize {
  length: number
  height: number
}

/** The band a "Band" switch starts with: the whole face, so nothing moves until its numbers or handles do. */
export const startingBand = (face: FaceSize): PatternBand => ({ x0: 0, x1: roundMillimetre(face.length), y0: 0, y1: roundMillimetre(face.height) })

/** A new rule's min and max for each property: a small change, within its limits (rule 3). */
export const RULE_RANGES: Record<FacadeRuleProperty, { min: number; max: number }> = {
  push: { min: 0, max: 0.05 },
  turn: { min: 0, max: 20 },
  tilt: { min: 0, max: 20 },
  size: { min: 1, max: 1.5 },
  omit: { min: 0, max: 1 },
  shade: { min: -0.3, max: 0 },
  open: { min: 0, max: 0.5 },
}

/**
 * An image driver with no picture yet: one black pixel (0 everywhere), so the rule is valid until one is chosen. It is
 * marked by its data: "AB==" reads as that one 0 byte, but no picture is ever written so (base64 writes it "AA=="), so a
 * real 1 × 1 picture is never taken for it.
 */
export const NO_IMAGE = { kind: 'image', data: 'AB==', width: 1, height: 1 } as const satisfies FacadeDriver
export const isNoImage = (driver: FacadeDriver): boolean =>
  driver.kind === 'image' && driver.data === NO_IMAGE.data && driver.width === 1 && driver.height === 1

/**
 * Where a rule is now in a stack that may have changed since it was at `index` (a picture read while the rules move):
 * the same rule, by its content; -1 when it is gone or cannot be told from another like it.
 */
export function ruleIndexOf(rules: readonly FacadeRule[], rule: FacadeRule, index: number): number {
  const text = JSON.stringify(rule)
  const same = (other: FacadeRule | undefined) => other !== undefined && JSON.stringify(other) === text
  if (same(rules[index])) return index
  const found = rules.flatMap((other, i) => (same(other) ? [i] : []))
  return found.length === 1 ? found[0] : -1
}

/** A driver of a kind with its starting numbers, placed on a face of this size. */
export function newDriver(kind: FacadeDriverKind, face: FaceSize): FacadeDriver {
  const r = roundMillimetre
  switch (kind) {
    case 'constant':
      return { kind, value: 0.5 }
    case 'wave':
      return { kind, direction: 0, length: 2, phase: 0 }
    case 'point':
      return { kind, x: r(face.length / 2), y: r(face.height / 2), radius: 1 }
    case 'curve':
      return { kind, points: [{ x: r(face.length / 4), z: r(face.height / 2) }, { x: r((face.length * 3) / 4), z: r(face.height / 2) }], radius: 0.5 }
    case 'noise':
      return { kind, scale: 1, seed: 1 }
    case 'height':
      return { kind }
    case 'openings':
      return { kind, radius: 1 }
    case 'image':
      return { ...NO_IMAGE }
  }
}

/** A new rule on this property: a wave by default, linear. */
export const newRule = (property: FacadeRuleProperty, face: FaceSize): FacadeRule => ({ property, driver: newDriver('wave', face), ...RULE_RANGES[property], ease: 'linear' })

export const addRule =
  (property: FacadeRuleProperty, face: FaceSize): PatternChange =>
  (pattern) => ({ ...pattern, rules: [...pattern.rules, newRule(property, face)] })

export const removeRule =
  (index: number): PatternChange =>
  (pattern) => ({ ...pattern, rules: pattern.rules.filter((_, i) => i !== index) })

/** Moves a rule one place up (-1) or down (+1) the stack; no change at either end. */
export const moveRule =
  (index: number, by: 1 | -1): PatternChange =>
  (pattern) => {
    const to = index + by
    if (index < 0 || index >= pattern.rules.length || to < 0 || to >= pattern.rules.length) return pattern
    const rules = [...pattern.rules]
    ;[rules[index], rules[to]] = [rules[to], rules[index]]
    return { ...pattern, rules }
  }

/** A rule's property, min, max or ease changed. A new property takes that property's starting range. */
export const withRule =
  (index: number, patch: Partial<Pick<FacadeRule, 'property' | 'min' | 'max' | 'ease'>>): PatternChange =>
  (pattern) => {
    const rule = pattern.rules[index]
    if (!rule) return pattern
    const range = patch.property && patch.property !== rule.property ? RULE_RANGES[patch.property] : {}
    const rules = [...pattern.rules]
    rules[index] = { ...rule, ...range, ...patch }
    return { ...pattern, rules }
  }

/** A rule's driver replaced. */
export const withDriver =
  (index: number, driver: FacadeDriver): PatternChange =>
  (pattern) => {
    if (!pattern.rules[index]) return pattern
    const rules = [...pattern.rules]
    rules[index] = { ...rules[index], driver }
    return { ...pattern, rules }
  }

/** A rule's driver switched to another kind, with that kind's starting numbers; the same kind changes nothing. */
export const withDriverKind =
  (index: number, kind: FacadeDriverKind, face: FaceSize): PatternChange =>
  (pattern) =>
    pattern.rules[index] && pattern.rules[index].driver.kind !== kind ? withDriver(index, newDriver(kind, face))(pattern) : pattern

/** The seed "New seed" gives after this one: deterministic (no Math.random), and never the same. */
export const nextSeed = (seed: number): number => {
  const next = (Math.imul(Math.round(seed) | 0, 1103515245) + 12345) & 0x7fffffff
  return next === seed ? next + 1 : next
}
