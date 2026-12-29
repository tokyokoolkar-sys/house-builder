// v48 (SPEC v48 rule 14): the ten pairs a follower can be: what each follows, what it makes, its settings' defaults and
// bounds, and a reader that takes a follower record from a file (save v30) or drops it. Pure: no store, no renderer.
import type { Follower, FollowPair, Id, RoofStyle, RoomWall, Side } from '../../core/types'

/** v49: a follower of a room (its roof, or a floor over it), whose source is the level its walls stand on. */
export type RoomFollower = Extract<Follower, { pair: 'room-roof' | 'room-floor' }>

export const isRoomFollower = (follower: Pick<Follower, 'pair'>): follower is RoomFollower => follower.pair === 'room-roof' || follower.pair === 'room-floor'

/** A room link's walls in their stored order: by id, then side. */
export const byWall = (p: RoomWall, q: RoomWall) => (p.id < q.id ? -1 : p.id > q.id ? 1 : p.side < q.side ? -1 : p.side > q.side ? 1 : 0)

/** What a pair follows and what it makes, by the kind its parts are in the house (v49: a room, by its walls). */
export type SourceKind = 'wall' | 'floor' | 'roof' | 'room'
export type PartKind = 'floor' | 'roof' | 'column' | 'railing'

interface PairInfo {
  source: SourceKind
  makes: PartKind
  /** its button's label under the source's "Add along it", and the undo step's ("Follow: Floor") */
  label: string
  /** the undo step's, where that has kept its name from before v57 */
  step?: string
}

export const PAIRS: Readonly<Record<FollowPair, PairInfo>> = {
  'floor-floor': { source: 'floor', makes: 'floor', label: 'Floor above' },
  'wall-floor': { source: 'wall', makes: 'floor', label: 'Floor' },
  'wall-roof': { source: 'wall', makes: 'roof', label: 'Roof' },
  'wall-columns': { source: 'wall', makes: 'column', label: 'Columns' },
  'wall-facade': { source: 'wall', makes: 'railing', label: 'Pattern', step: 'Facade' },
  'floor-roof': { source: 'floor', makes: 'roof', label: 'Roof' },
  'floor-columns': { source: 'floor', makes: 'column', label: 'Columns' },
  'floor-facade': { source: 'floor', makes: 'railing', label: 'Pattern', step: 'Facade' },
  'roof-columns': { source: 'roof', makes: 'column', label: 'Columns' },
  'roof-facade': { source: 'roof', makes: 'railing', label: 'Pattern', step: 'Facade' },
  'room-roof': { source: 'room', makes: 'roof', label: 'Roof' },
  'room-floor': { source: 'room', makes: 'floor', label: 'Floor' },
}

/** The pairs built so far: the Follow row offers these (each phase of v48 adds its own). */
export const BUILT: ReadonlySet<FollowPair> = new Set<FollowPair>(['floor-floor', 'wall-floor', 'wall-roof', 'wall-columns', 'wall-facade', 'floor-roof', 'floor-columns', 'floor-facade', 'roof-columns', 'roof-facade', 'room-roof', 'room-floor'])

/** The pairs a source kind offers, in the order of its card's Follow row (SPEC v48 rule 4). */
export const PAIRS_OF: Readonly<Record<SourceKind, readonly FollowPair[]>> = {
  wall: ['wall-floor', 'wall-roof', 'wall-columns', 'wall-facade'],
  floor: ['floor-floor', 'floor-roof', 'floor-columns', 'floor-facade'],
  roof: ['roof-columns', 'roof-facade'],
  // v49: a room has no card; the Roof and Floor tools' Room modes make its followers.
  room: [],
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

/** A new follower of `pair` on `source`, with the defaults (a wall pair on `side`; a room pair on the walls of `room`). */
export function newFollower(id: Id, pair: FollowPair, source: Id, side: Side = 'left', room: readonly RoomWall[] = []): Follower {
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
    case 'room-roof':
    case 'room-floor':
      return { id, source, pair, room: room.map((wall) => ({ ...wall })) }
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
    case 'room-roof':
    case 'room-floor': {
      // v49 (save v31): a room's walls, each with its side; none well formed leaves no room to follow.
      const room = roomWalls(f.room)
      if (room.length === 0) return null
      if (base.pair === 'room-floor') return { ...base, room }
      return typeof f.style === 'string' && f.style !== 'flat' && ROOF_STYLES.includes(f.style as RoofStyle) ? { ...base, room, style: f.style as RoofStyle } : { ...base, room }
    }
  }
}

/** v49 (save v31): a room link's walls as a file holds them: each an id and a side, twice the same once. */
function roomWalls(value: unknown): RoomWall[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const walls: RoomWall[] = []
  for (const item of value as unknown[]) {
    if (typeof item !== 'object' || item === null) continue
    const { id, side } = item as Fields
    if (typeof id !== 'string' || (side !== 'left' && side !== 'right') || seen.has(`${id}|${side}`)) continue
    seen.add(`${id}|${side}`)
    walls.push({ id, side })
  }
  // In the order the settle keeps (byWall), so a file written in another is not rewritten by its first commit.
  return walls.sort(byWall)
}
