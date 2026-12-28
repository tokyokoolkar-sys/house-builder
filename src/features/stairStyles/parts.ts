// v55 (SPEC v55 rules 14 to 20): what a style is made of, as plain parts without three.js: each a kind of shape, its size, where
// it stands and how it is turned, and what it is made of. partGeometry.ts makes the shapes.

export interface P2 {
  x: number
  z: number
}

/** A place and a turn about y: local +x points along (cos yaw, -sin yaw) on plan, local +z to the right of that. */
export interface Place extends P2 {
  y: number
  yaw: number
}

/** what a part is made of: the wood and the frame are the two colours (rule 15), the glass is the house's, its cut edges and the steel are fixed */
export type Stuff = 'wood' | 'frame' | 'glass' | 'edge' | 'steel'

interface Made {
  of: Stuff
  /** bars, clamps, brackets and handrails: too thin for the bounced light's rays */
  thin?: true
}

/** [along, up, across] */
export type Size = [number, number, number]

/** A box round its middle; with a bevel its upright edges are taken off by that much. */
export interface BoxPart extends Made {
  kind: 'box'
  at: Place
  size: Size
  bevel?: number
}
/** A plate on a wall, `at` the middle of its back; local +x points off the wall, and its front's edges are taken off by `bevel`. */
export interface PlatePart extends Made {
  kind: 'plate'
  at: Place
  size: Size
  bevel: number
}
/** A low roof of four slopes on the middle of its base. */
export interface PointPart extends Made {
  kind: 'point'
  at: Place
  size: Size
}
/** A round bar round its middle. */
export interface RoundPart extends Made {
  kind: 'round'
  at: Place
  radius: number
  length: number
  axis: 'up' | 'across'
}
/** A step's board: `at` is the middle of its top's front edge, its front rounded, `size` its depth, thickness and width. */
export interface NosePart extends Made {
  kind: 'nose'
  at: Place
  size: Size
}
/** A handrail's piece, from the middle of its top at `at`; `climb` metres up for each along; each end cut `skew` metres on for each to the right. */
export interface RailPart extends Made {
  kind: 'rail'
  at: Place
  length: number
  climb: number
  section: { width: number; height: number; top: number; bottom: number }
  skew: [number, number]
  /** where its grain starts, metres along the rail */
  from: number
}
/** An upright board or pane from `at`: the heights of its foot and of its head at both ends, over at.y. */
export interface SlabPart extends Made {
  kind: 'slab'
  at: Place
  length: number
  foot: [number, number]
  head: [number, number]
  thick: number
  skew: [number, number]
  from: number
}
/** The narrow faces of a pane, which has the same place and heights: its lower one, and its upright ones where `ends` says. */
export interface RimPart extends Made {
  kind: 'rim'
  at: Place
  length: number
  foot: [number, number]
  head: [number, number]
  thick: number
  ends: [boolean, boolean]
}
/** A side view, in metres along and up, drawn `width` across round `at`. */
export interface PrismPart extends Made {
  kind: 'prism'
  at: Place
  outline: [number, number][]
  width: number
}
/** A level board of any outline on plan, its grain along x or z. */
export interface FlatPart extends Made {
  kind: 'flat'
  outline: P2[]
  top: number
  thick: number
  grain: 'x' | 'z'
}

export type Part = BoxPart | PlatePart | PointPart | RoundPart | NosePart | RailPart | SlabPart | RimPart | PrismPart | FlatPart

export const yawOf = (dir: P2): number => Math.atan2(-dir.z, dir.x)
/** to the right of a way on plan, seen from above: the climber's right */
export const rightOf = (dir: P2): P2 => ({ x: -dir.z, z: dir.x })
export const plus = (p: P2, dir: P2, by: number): P2 => ({ x: p.x + dir.x * by, z: p.z + dir.z * by })
export const dot = (a: P2, b: P2): number => a.x * b.x + a.z * b.z
export const between = (a: P2, b: P2): number => Math.hypot(b.x - a.x, b.z - a.z)
export function wayTo(a: P2, b: P2): P2 {
  const length = between(a, b)
  return { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
}
export const place = (p: P2, y: number, dir: P2): Place => ({ x: p.x, y, z: p.z, yaw: yawOf(dir) })
