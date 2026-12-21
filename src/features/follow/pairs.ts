// v48 (SPEC v48 rule 14): the ten pairs a follower can be: what each follows, what it makes, its settings' defaults and
// bounds, and a reader that takes a follower record from a file (save v30) or drops it. Pure: no store, no renderer.
import type { Follower, FollowPair, Id, RoofStyle, Side } from '../../core/types'

/** What a pair follows and what it makes, by the kind its parts are in the house. */
export type SourceKind = 'wall' | 'floor' | 'roof'
export type PartKind = 'floor' | 'roof' | 'column' | 'railing'

interface PairInfo {
  source: SourceKind
  makes: PartKind
  /** the Follow button's label in the source's card, and the undo step's ("Follow: Floor") */
  label: string
}

export const PAIRS: Readonly<Record<FollowPair, PairInfo>> = {
  'floor-floor': { source: 'floor', makes: 'floor', label: 'Floor above' },
  'wall-floor': { source: 'wall', makes: 'floor', label: 'Floor' },
  'wall-roof': { source: 'wall', makes: 'roof', label: 'Roof' },
  'wall-columns': { source: 'wall', makes: 'column', label: 'Columns' },
  'wall-facade': { source: 'wall', makes: 'railing', label: 'Facade' },
  'floor-roof': { source: 'floor', makes: 'roof', label: 'Roof' },
  'floor-columns': { source: 'floor', makes: 'column', label: 'Columns' },
  'floor-facade': { source: 'floor', makes: 'railing', label: 'Facade' },
  'roof-columns': { source: 'roof', makes: 'column', label: 'Columns' },
  'roof-facade': { source: 'roof', makes: 'railing', label: 'Facade' },
}

/** The pairs built so far: the Follow row offers these (each phase of v48 adds its own). */
export const BUILT: ReadonlySet<FollowPair> = new Set<FollowPair>(['floor-floor', 'wall-floor', 'wall-roof', 'wall-columns', 'wall-facade', 'floor-roof', 'floor-columns', 'floor-facade', 'roof-columns', 'roof-facade'])

/** The pairs a source kind offers, in the order of its card's Follow row (SPEC v48 rule 4). */
export const PAIRS_OF: Readonly<Record<SourceKind, readonly FollowPair[]>> = {
  wall: ['wall-floor', 'wall-roof', 'wall-columns', 'wall-facade'],
  floor: ['floor-floor', 'floor-roof', 'floor-columns', 'floor-facade'],
  roof: ['roof-columns', 'roof-facade'],
}

/** v48 round 1 Q8, Q10, Q11; v46 round 4: the settings a new follower starts with, metres. */
export const FOLLOW_DEFAULTS = {
  inset: 0,
  width: 1.2,
  depth: 1.2,
  columnSetOut: 1.2,
  screenSetOut: 0.6,
  columnSetIn: 0.15,
  screenSetIn: 0.1,
  spacing: 3,
  hangDepth: 1,
} as const

/** Each setting's bounds, metres: a value read or typed past them is held to them. */
export const FOLLOW_BOUNDS = {
  inset: [-5, 5],
  width: [0.3, 10],
  depth: [0.3, 10],
  setOut: [0, 10],
  setIn: [0, 5],
  spacing: [0.5, 10],
  hangDepth: [0.1, 6],
} as const satisfies Record<string, readonly [number, number]>

export type FollowBound = keyof typeof FOLLOW_BOUNDS

export const holdTo = (bound: FollowBound, value: number): number => {
  const [min, max] = FOLLOW_BOUNDS[bound]
  return Math.min(max, Math.max(min, value))
}

/** A new follower of `pair` on `source`, with the defaults (a wall pair on `side`). */
export function newFollower(id: Id, pair: FollowPair, source: Id, side: Side = 'left'): Follower {
  const d = FOLLOW_DEFAULTS
  switch (pair) {
    case 'floor-floor':
      return { id, source, pair, inset: d.inset }
    case 'wall-floor':
      return { id, source, pair, side, width: d.width }
    case 'wall-roof':
      return { id, source, pair, side, depth: d.depth }
    case 'wall-columns':
      return { id, source, pair, side, setOut: d.columnSetOut, spacing: d.spacing }
    case 'wall-facade':
      return { id, source, pair, side, setOut: d.screenSetOut }
    case 'floor-roof':
      return { id, source, pair }
    case 'floor-columns':
      return { id, source, pair, setIn: d.columnSetIn, spacing: d.spacing }
    case 'floor-facade':
      return { id, source, pair, setIn: d.screenSetIn }
    case 'roof-columns':
      return { id, source, pair, setIn: d.columnSetIn, spacing: d.spacing }
    case 'roof-facade':
      return { id, source, pair, depth: d.hangDepth }
  }
}

const ROOF_STYLES: readonly RoofStyle[] = ['flat', 'gable', 'cone', 'hip', 'shed', 'butterfly', 'mansard']

type Fields = Record<string, unknown>

/** A number held to its bounds, or the default when the value is no finite number. */
function setting(f: Fields, key: string, bound: FollowBound, fallback: number): number {
  const value = f[key]
  return typeof value === 'number' && Number.isFinite(value) ? holdTo(bound, value) : fallback
}

/**
 * v48 (save v30, SPEC v48 rule 1): a follower record as a file holds it, well formed, or null (dropped): a pair the app
 * does not know, or no source id. Settings past their bounds are held to them; missing ones take the defaults.
 */
export function readFollower(id: Id, value: unknown): Follower | null {
  if (typeof value !== 'object' || value === null) return null
  const f = value as Fields
  const pair = f.pair
  if (typeof pair !== 'string' || !Object.hasOwn(PAIRS, pair) || typeof f.source !== 'string') return null
  const base = newFollower(id, pair as FollowPair, f.source, f.side === 'right' ? 'right' : 'left')
  const run = f.run === true ? { run: true as const } : {}
  const d = FOLLOW_DEFAULTS
  switch (base.pair) {
    case 'floor-floor':
      return { ...base, inset: setting(f, 'inset', 'inset', d.inset) }
    case 'wall-floor':
      return { ...base, ...run, width: setting(f, 'width', 'width', d.width) }
    case 'wall-roof':
      return { ...base, ...run, depth: setting(f, 'depth', 'depth', d.depth), ...(f.style === 'shed' ? { style: 'shed' as const } : {}) }
    case 'wall-columns':
      return { ...base, ...run, setOut: setting(f, 'setOut', 'setOut', d.columnSetOut), spacing: setting(f, 'spacing', 'spacing', d.spacing) }
    case 'wall-facade':
      return { ...base, ...run, setOut: setting(f, 'setOut', 'setOut', d.screenSetOut) }
    case 'floor-roof':
      return typeof f.style === 'string' && f.style !== 'flat' && ROOF_STYLES.includes(f.style as RoofStyle) ? { ...base, style: f.style as RoofStyle } : base
    case 'floor-columns':
    case 'roof-columns':
      return { ...base, setIn: setting(f, 'setIn', 'setIn', d.columnSetIn), spacing: setting(f, 'spacing', 'spacing', d.spacing) }
    case 'floor-facade':
      return { ...base, setIn: setting(f, 'setIn', 'setIn', d.screenSetIn) }
    case 'roof-facade':
      return { ...base, depth: setting(f, 'depth', 'hangDepth', d.hangDepth) }
  }
}
