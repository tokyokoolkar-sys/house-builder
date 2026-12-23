// v45 (SPEC v45 H2): what a neighbour house is made of, before it becomes geometry. A house is a list of parts in its
// own frame (x across its frontage, z from back to front, y up from the ground), each a box, a flat polygon or a slab
// with a paint and a kind. The facade helpers here lay glazing, frames, doors and slats on a volume's faces.

/** the palette, as sRGB hex; Clay (phase D) draws all but glass in one colour, by the street layer's material */
export const PAINTS = {
  render: '#ecebe6',
  renderGrey: '#c9c6bf',
  timber: '#8b6b52',
  dark: '#3a3c3f',
  glass: '#34414a',
  frame: '#2e3134',
  door: '#6b4a33',
  wood: '#a8754b',
  white: '#f1eee6',
  stone: '#8b8174',
  orange: '#d27a2c',
  teal: '#2f7a76',
  mustard: '#c99a2e',
  screen: '#e3dac8',
  screenHole: '#7d766a',
  roofDark: '#4b4a47',
  tile: '#4d3d34',
  black: '#2c2c2c',
  falu: '#7a2b23',
  greywood: '#8d877d',
  cream: '#eee6d4',
  charcoal: '#3b3b3b',
  lightwood: '#c9a77c',
  hedge: '#4f6b3a',
} as const

export type Paint = keyof typeof PAINTS
/** massing: the volumes and roofs (the only kind bounced light traces); detail: everything laid on them; glass: panes */
export type Kind = 'massing' | 'detail' | 'glass'
export type Point = readonly [number, number, number]

export type Part = (
  | { type: 'box'; min: Point; max: Point; paint: Paint; kind: Kind }
  | { type: 'poly'; points: readonly Point[]; paint: Paint; kind: Kind }
  | { type: 'slab'; points: readonly Point[]; thickness: number; paint: Paint; kind: Kind }
) & {
  /** v51: glass with no room behind it (a railing), which is never lit at night */
  open?: true
}

const EPS = 1e-9

/** The parts of one house, in the order drawn. */
export class Parts {
  readonly list: Part[] = []
  /** a carport's span across the frontage and the z of its back (where a driveway under it ends), when the house has one */
  carport: { x0: number; x1: number; back: number } | null = null

  /** A box from (x0, y0, z0) to (x1, y1, z1). A corner past the other on any axis is a bug (rule H2): it throws. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, paint: Paint, kind: Kind, open = false): void {
    if (x1 < x0 - EPS || y1 < y0 - EPS || z1 < z0 - EPS) throw new Error(`inverted box ${[x0, y0, z0, x1, y1, z1].map((v) => v.toFixed(3)).join(' ')}`)
    this.list.push({ type: 'box', min: [x0, y0, z0], max: [x1, y1, z1], paint, kind, ...(open ? { open } : {}) })
  }

  /** A flat convex polygon, drawn from both sides (a gable end, a glazed gable). */
  poly(paint: Paint, points: readonly Point[], kind: Kind): void {
    this.list.push({ type: 'poly', points, paint, kind })
  }

  /** A convex polygon given `thickness` straight up: a roof plane. */
  slab(paint: Paint, points: readonly Point[], thickness: number, kind: Kind): void {
    this.list.push({ type: 'slab', points, thickness, paint, kind })
  }
}

/** A box-shaped volume of the house: plan x0..x1, z0..z1, from y0 up to y1. */
export interface Volume {
  x0: number
  z0: number
  x1: number
  z1: number
  y0: number
  y1: number
}

export function volume(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): Volume {
  if (x1 < x0 - EPS || z1 < z0 - EPS || y1 < y0 - EPS) throw new Error(`inverted volume ${[x0, z0, x1, z1, y0, y1].map((v) => v.toFixed(3)).join(' ')}`)
  return { x0, z0, x1, z1, y0, y1 }
}

/** front faces +z, back -z, left -x, right +x */
export type Face = 'front' | 'back' | 'left' | 'right'

export const mass = (parts: Parts, v: Volume, paint: Paint): void => parts.box(v.x0, v.y0, v.z0, v.x1, v.y1, v.z1, paint, 'massing')

/** a face's length: along x for front and back, along z for the sides */
export const faceLength = (v: Volume, face: Face): number => (face === 'front' || face === 'back' ? v.x1 - v.x0 : v.z1 - v.z0)

/**
 * A plate on one face of a volume: `u0..u1` along the face (from its left end seen from outside), `h0..h1` up, standing
 * `out` proud of it.
 */
export function panel(parts: Parts, v: Volume, face: Face, u0: number, u1: number, h0: number, h1: number, out: number, paint: Paint, kind: Kind): void {
  if (face === 'front') parts.box(v.x0 + u0, h0, v.z1, v.x0 + u1, h1, v.z1 + out, paint, kind)
  else if (face === 'back') parts.box(v.x1 - u1, h0, v.z0 - out, v.x1 - u0, h1, v.z0, paint, kind)
  else if (face === 'left') parts.box(v.x0 - out, h0, v.z0 + u0, v.x0, h1, v.z0 + u1, paint, kind)
  else parts.box(v.x1, h0, v.z1 - u1, v.x1 + out, h1, v.z1 - u0, paint, kind)
}

/** A glazed stretch: glass, with mullions about every `mullion` metres and a head and a sill. Under 0.3 m wide, nothing. */
export function glazing(parts: Parts, v: Volume, face: Face, u0: number, u1: number, h0: number, h1: number, mullion: number): void {
  if (u1 - u0 < 0.3 || h1 - h0 < 0.3) return
  panel(parts, v, face, u0, u1, h0, h1, 0.03, 'glass', 'glass')
  const n = Math.max(1, Math.round((u1 - u0) / mullion))
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n
    panel(parts, v, face, Math.max(u0, u - 0.04), Math.min(u1, u + 0.04), h0, h1, 0.06, 'frame', 'detail')
  }
  panel(parts, v, face, u0, u1, h1 - 0.06, h1, 0.06, 'frame', 'detail')
  panel(parts, v, face, u0, u1, h0, h0 + 0.06, 0.06, 'frame', 'detail')
}

export interface Bays {
  bay: number
  w: number
  h: number
  sill: number
  skip?: (i: number, n: number) => boolean
}

/** Windows in bays along a face: one every `bay` metres or so, `w` wide and `h` tall, `sill` over `base`. */
export function punched(parts: Parts, v: Volume, face: Face, base: number, bays: Bays): void {
  const length = faceLength(v, face)
  const n = Math.max(1, Math.floor((length - 0.4) / bays.bay))
  const step = length / n
  for (let i = 0; i < n; i++) {
    if (bays.skip?.(i, n)) continue
    const centre = (i + 0.5) * step
    const w = Math.min(bays.w, step - 0.5)
    if (w < 0.3) continue
    glazing(parts, v, face, centre - w / 2, centre + w / 2, base + bays.sill, base + bays.sill + bays.h, 9)
  }
}

/** A door 1 m wide and 2.2 m tall, centred `u` along the face, standing on `base`. */
export function door(parts: Parts, v: Volume, face: Face, u: number, base: number, paint: Paint = 'door'): void {
  const length = faceLength(v, face)
  if (length < 1.2) return
  const at = Math.min(Math.max(u, 0.6), length - 0.6)
  panel(parts, v, face, at - 0.5, at + 0.5, base, base + 2.2, 0.05, paint, 'detail')
}

/** Upright slats from `u0` to `u1` along a face, `pitch` apart, each `width` wide and `out` deep. */
export function slats(parts: Parts, v: Volume, face: Face, u0: number, u1: number, h0: number, h1: number, pitch: number, width: number, out: number, paint: Paint): void {
  for (let u = u0; u + width <= u1 + EPS; u += pitch) panel(parts, v, face, u, u + width, h0, h1, out, paint, 'detail')
}

export interface Random {
  /** a number in [a, b) */
  range: (a: number, b: number) => number
  pick: <T>(items: readonly T[]) => T
  chance: (p: number) => boolean
}

export function randomTools(random: () => number): Random {
  return {
    range: (a, b) => a + random() * (b - a),
    pick: (items) => items[Math.min(items.length - 1, Math.floor(random() * items.length))],
    chance: (p) => random() < p,
  }
}
