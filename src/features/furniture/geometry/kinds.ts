// v18: each kind's massing (SPEC v18 rule 6): simple shapes that read at a glance, and from above. A builder works in
// the piece's frame (see massing.ts) and adds boxes, discs and rings; Massing keeps each part inside the body. Fronts
// face +z: a door or drawer front stands just proud of its carcass, and a handle sits on it.
import type { BufferGeometry } from 'three'
import type { FurnitureKind, FurnitureMark } from '../../../core/types'
import { type Box, Massing, type Rect } from './massing'
import { isPlantKind } from '../furnitureKinds'
import { buildPlantGeometry, type PlantInput } from './plants'

type Builder = (m: Massing, marks: readonly FurnitureMark[]) => void

/** the carcass front sits this far behind the body's front; a front stands FRONT proud of the carcass, short of the body */
const CARCASS = 0.04
const FRONT = 0.02
/** the gap between two fronts */
const GAP = 0.003
/** a kick recess under a run or unit */
const PLINTH = 0.1
/** a worktop's thickness, and how far a sink's bowl floor sits below the top */
const WORKTOP = 0.03
const SINK_FLOOR = 0.12
/** a sink or hob cut-out's half-width along the run, and its half-depth either side of the centre line */
const SINK_HALF = 0.22
const HOB_HALF = 0.2
const CUT_DEPTH_HALF = 0.2
/** a door per this much width */
const DOOR_WIDTH = 0.6
/** sofa heights, metres: base to the seat, the seat to the top of the cushions' arms */
const SOFA_BASE = 0.35
const SOFA_SEAT = 0.5
const SOFA_BACK = 0.2
const SOFA_FRONT = 0.02

const count = (width: number, min: number) => Math.max(min, Math.round(width / DOOR_WIDTH))
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** the carcass of a unit: its full width and depth, from y0 to y1, its front set back */
function carcassBox(m: Massing, y0: number, y1: number): Box {
  return { x0: -m.w / 2, x1: m.w / 2, y0, y1, z0: -m.d / 2, z1: m.d / 2 - CARCASS }
}

/** the worktop slab: its full footprint, the top thickness */
function topBox(m: Massing, h: number): Box {
  return { x0: -m.w / 2, x1: m.w / 2, y0: h - WORKTOP, y1: h, z0: -m.d / 2, z1: m.d / 2 }
}

function carcass(m: Massing, x0: number, x1: number, y0: number, y1: number): void {
  m.box(x0, x1, y0, y1, -m.d / 2, m.d / 2 - CARCASS)
}

/** a handle on a front: a bar across a drawer's middle, or an upright grip near the seam of a door */
function handle(m: Massing, a: number, b: number, c: number, e: number, nearRight: boolean): void {
  const z0 = m.d / 2 - FRONT
  const z1 = m.d / 2
  const wide = b - a
  const tall = e - c
  if (wide >= 1.5 * tall) {
    if (wide < 0.12) return
    const mx = (a + b) / 2
    const my = (c + e) / 2
    m.box(mx - 0.06, mx + 0.06, my - 0.01, my + 0.01, z0, z1)
    return
  }
  if (tall < 0.12) return
  const x = nearRight ? b - 0.05 : a + 0.05
  m.box(x - 0.01, x + 0.01, e - 0.14, e - 0.04, z0, z1)
}

/** door and drawer fronts across x0..x1 and y0..y1: `cols` doors side by side, split into rows at the given shares of the height */
function fronts(m: Massing, x0: number, x1: number, y0: number, y1: number, cols: number, splits: number[] = []): void {
  const z0 = m.d / 2 - CARCASS
  const z1 = m.d / 2 - FRONT
  const colWidth = (x1 - x0) / cols
  const rows = [y0, ...splits.map((f) => y0 + f * (y1 - y0)), y1]
  for (let i = 0; i < cols; i++) {
    const a = x0 + i * colWidth + GAP
    const b = x0 + (i + 1) * colWidth - GAP
    // a door left of the middle takes its handle at its right edge, one right of it at its left
    const nearRight = (a + b) / 2 < 0
    for (let j = 0; j + 1 < rows.length; j++) {
      const c = rows[j] + GAP
      const e = rows[j + 1] - GAP
      m.box(a, b, c, e, z0, z1)
      handle(m, a, b, c, e, nearRight)
    }
  }
}

function cushions(m: Massing, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, n: number): void {
  const width = (x1 - x0) / n
  for (let i = 0; i < n; i++) m.box(x0 + i * width + GAP, x0 + (i + 1) * width - GAP, y0, y1, z0, z1)
}

/** legs at the four corners: `size` square, `inset` from the edges, up to height `top` */
function legs(m: Massing, size: number, inset: number, top: number): void {
  for (const x0 of [-m.w / 2 + inset, m.w / 2 - inset - size]) {
    for (const z0 of [-m.d / 2 + inset, m.d / 2 - inset - size]) m.box(x0, x0 + size, 0, top, z0, z0 + size)
  }
}

/** the cut-outs of one kind along a run: a sink or hob centred at its mark (metres from the left end), kept inside the run */
function cutsFor(m: Massing, marks: readonly FurnitureMark[], kind: FurnitureMark['kind'], half: number): Rect[] {
  const depth = Math.max(0.02, Math.min(CUT_DEPTH_HALF, m.d / 2 - 0.05))
  return marks
    .filter((mark) => mark.kind === kind)
    .map((mark) => {
      const cx = clamp(mark.at - m.w / 2, -m.w / 2 + half, m.w / 2 - half)
      return { x0: cx - half, x1: cx + half, z0: -depth, z1: depth }
    })
}

/** a hob: its plate in the cut-out, with four burners standing a centimetre proud of it */
function hob(m: Massing, cut: Rect): void {
  const cx = (cut.x0 + cut.x1) / 2
  m.box(cut.x0, cut.x1, m.h - WORKTOP, m.h - 0.02, cut.z0, cut.z1)
  for (const dx of [-0.1, 0.1]) {
    for (const dz of [-0.1, 0.1]) m.disc(cx + dx, dz, 0.075, 0.075, m.h - 0.02, m.h - 0.01)
  }
}

const bed: Builder = (m) => {
  const { w, d, h } = m
  m.box(-w / 2, w / 2, 0, 0.25, -d / 2, d / 2) // the base, to the foot
  m.box(-w / 2, w / 2, 0, h, -d / 2, -d / 2 + 0.1) // the headboard, full height at the head
  m.box(-w / 2 + 0.02, w / 2 - 0.02, 0.25, 0.45, -d / 2 + 0.1, d / 2 - 0.02) // the mattress, top at 0.45
  const two = w >= 1.1
  const pillow = two ? Math.min(0.5, w / 2 - 0.04) : Math.min(0.6, w - 0.3)
  for (const x of two ? [-w / 4, w / 4] : [0]) m.box(x - pillow / 2, x + pillow / 2, 0.45, 0.57, -d / 2 + 0.12, -d / 2 + 0.5)
}

const bedside: Builder = (m) => {
  carcass(m, -m.w / 2, m.w / 2, 0, m.h)
  fronts(m, -m.w / 2, m.w / 2, 0.02, m.h - 0.02, 1, [0.5])
}

const wardrobe: Builder = (m) => {
  carcass(m, -m.w / 2, m.w / 2, 0, m.h)
  fronts(m, -m.w / 2, m.w / 2, 0.02, m.h - 0.02, count(m.w, 2))
}

const desk: Builder = (m) => {
  const { w, d, h } = m
  m.box(-w / 2, w / 2, h - 0.03, h, -d / 2, d / 2)
  legs(m, 0.05, 0.02, h - 0.03)
}

const deskChair: Builder = (m) => {
  const { w, d, h } = m
  m.disc(0, 0, Math.min(0.2, w / 2 - 0.02), Math.min(0.2, d / 2 - 0.02), 0, 0.05) // the foot, round on the floor
  m.disc(0, 0, 0.03, 0.03, 0.05, 0.42) // the stem
  m.box(-w / 2 + 0.02, w / 2 - 0.02, 0.42, 0.48, -d / 2 + 0.02, d / 2 - 0.02) // the seat
  m.box(-w / 2 + 0.03, w / 2 - 0.03, 0.5, h, -d / 2, -d / 2 + 0.05) // the back
}

const diningChair: Builder = (m) => {
  const { w, d, h } = m
  const seat = 0.45
  legs(m, 0.04, 0.03, seat - 0.03)
  m.box(-w / 2, w / 2, seat - 0.03, seat, -d / 2, d / 2)
  m.box(-w / 2 + 0.03, w / 2 - 0.03, seat, h, -d / 2, -d / 2 + 0.05)
}

/** a sofa with arms of `arm` width, a back, and seat cushions sized to the run */
const sofa = (arm: number): Builder => (m) => {
  const { w, d, h } = m
  m.box(-w / 2, w / 2, 0, SOFA_BASE, -d / 2, d / 2)
  m.box(-w / 2, -w / 2 + arm, 0, h, -d / 2, d / 2)
  m.box(w / 2 - arm, w / 2, 0, h, -d / 2, d / 2)
  m.box(-w / 2 + arm, w / 2 - arm, SOFA_BASE, h, -d / 2, -d / 2 + SOFA_BACK)
  const n = Math.max(1, Math.round((w - 2 * arm) / DOOR_WIDTH))
  cushions(m, -w / 2 + arm, w / 2 - arm, SOFA_BASE, SOFA_SEAT, -d / 2 + SOFA_BACK, d / 2 - SOFA_FRONT, n)
}

/** an L-sofa: the run along the back, the chaise on the +x side (a right-handed piece; the layer mirrors it) */
const lSofa: Builder = (m) => {
  const { w, d, h } = m
  const chaise = 0.9
  const arm = 0.18
  const back = 0.22
  const z0 = -d / 2
  const runFront = z0 + chaise
  m.box(-w / 2, w / 2, 0, SOFA_BASE, z0, runFront) // the run's base
  m.box(w / 2 - chaise, w / 2, 0, SOFA_BASE, runFront, d / 2) // the chaise's base
  m.box(-w / 2, w / 2, 0, h, z0, z0 + back) // the back, across the whole run
  m.box(-w / 2, -w / 2 + arm, 0, h, z0, runFront) // the run's left arm
  m.box(w / 2 - arm, w / 2, 0, h, z0, d / 2) // the right arm, along the chaise
  const n = Math.max(1, Math.round((w - 2 * arm) / DOOR_WIDTH))
  cushions(m, -w / 2 + arm, w / 2 - arm, SOFA_BASE, SOFA_SEAT, z0 + back, runFront - SOFA_FRONT, n)
  cushions(m, w / 2 - chaise, w / 2 - arm, SOFA_BASE, SOFA_SEAT, runFront, d / 2 - SOFA_FRONT, 1)
}

const coffeeTable: Builder = (m) => {
  const { w, d, h } = m
  m.box(-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2)
  legs(m, 0.04, 0.03, h - 0.04)
  m.box(-w / 2 + 0.08, w / 2 - 0.08, 0.1, 0.13, -d / 2 + 0.08, d / 2 - 0.08) // a lower shelf
}

const tvUnit: Builder = (m) => {
  const { w, d, h } = m
  m.box(-w / 2 + 0.03, w / 2 - 0.03, 0, 0.06, -d / 2, d / 2 - 0.1) // the plinth, set back
  carcass(m, -w / 2, w / 2, 0.06, h)
  fronts(m, -w / 2, w / 2, 0.08, h - 0.02, count(w, 2))
}

const bookshelf: Builder = (m) => {
  const { w, d, h } = m
  const side = 0.02
  m.box(-w / 2, -w / 2 + side, 0, h, -d / 2, d / 2)
  m.box(w / 2 - side, w / 2, 0, h, -d / 2, d / 2)
  m.box(-w / 2, w / 2, 0, side, -d / 2, d / 2)
  m.box(-w / 2, w / 2, h - side, h, -d / 2, d / 2)
  m.box(-w / 2, w / 2, 0, h, -d / 2, -d / 2 + 0.01) // the back panel
  const shelves = Math.max(0, Math.round(h / 0.35) - 1)
  for (let i = 1; i <= shelves; i++) {
    const y = (i * h) / (shelves + 1)
    m.box(-w / 2 + side, w / 2 - side, y - 0.01, y + 0.01, -d / 2 + 0.01, d / 2)
  }
}

const diningTable: Builder = (m) => {
  const { w, d, h } = m
  m.box(-w / 2, w / 2, h - 0.03, h, -d / 2, d / 2)
  legs(m, 0.06, 0.05, h - 0.03)
}

const roundTable: Builder = (m) => {
  const { w, d, h } = m
  m.disc(0, 0, w / 2, d / 2, h - 0.03, h) // the top
  m.disc(0, 0, 0.06, 0.06, 0.03, h - 0.03) // the pedestal
  m.disc(0, 0, 0.3, 0.3, 0, 0.03) // its foot
}

const kitchenRun: Builder = (m, marks) => {
  const { w, d, h } = m
  m.box(-w / 2, w / 2, 0, PLINTH, -d / 2, d / 2 - 0.1) // the kick recess
  const sinks = cutsFor(m, marks, 'sink', SINK_HALF)
  const hobs = cutsFor(m, marks, 'hob', HOB_HALF)
  // A sink's bowl is the carcass top dropped below the worktop, inside the cut-out.
  m.holed(
    carcassBox(m, PLINTH, h - WORKTOP),
    sinks.map((rect) => ({ rect, floorTop: h - SINK_FLOOR })),
  )
  m.holed(
    topBox(m, h),
    [...sinks, ...hobs].map((rect) => ({ rect })),
  )
  for (const cut of hobs) hob(m, cut)
  fronts(m, -w / 2, w / 2, PLINTH, h - WORKTOP, count(w, 1))
}

/** an island: the run's carcass set in on every side, the worktop all round, doors on the front */
const island: Builder = (m) => {
  const { w, d, h } = m
  m.box(-w / 2 + 0.08, w / 2 - 0.08, 0, PLINTH, -d / 2 + 0.08, d / 2 - 0.08)
  m.box(-w / 2 + 0.04, w / 2 - 0.04, PLINTH, h - WORKTOP, -d / 2 + 0.04, d / 2 - 0.04)
  m.box(-w / 2, w / 2, h - WORKTOP, h, -d / 2, d / 2)
  fronts(m, -w / 2 + 0.04, w / 2 - 0.04, PLINTH, h - WORKTOP, count(w - 0.08, 1))
}

const wallCabinet: Builder = (m) => {
  carcass(m, -m.w / 2, m.w / 2, 0, m.h)
  fronts(m, -m.w / 2, m.w / 2, 0, m.h, count(m.w, 1))
}

const tallUnit: Builder = (m) => {
  const { w, d, h } = m
  m.box(-w / 2, w / 2, 0, PLINTH, -d / 2, d / 2 - 0.1)
  carcass(m, -w / 2, w / 2, PLINTH, h)
  fronts(m, -w / 2, w / 2, PLINTH, h, 1, [0.5])
}

const fridge: Builder = (m) => {
  carcass(m, -m.w / 2, m.w / 2, 0, m.h)
  fronts(m, -m.w / 2, m.w / 2, 0, m.h, 1, [0.35])
}

/** a vanity: the carcass with its top cut for a bowl, doors below */
const basin: Builder = (m) => {
  const { w, d, h } = m
  m.box(-w / 2, w / 2, 0, PLINTH, -d / 2, d / 2 - 0.1)
  const bowl: Rect = { x0: -0.2, x1: 0.2, z0: -0.15, z1: 0.1 }
  m.holed(carcassBox(m, PLINTH, h - WORKTOP), [{ rect: bowl, floorTop: h - 0.12 }])
  m.holed(topBox(m, h), [{ rect: bowl }])
  fronts(m, -w / 2, w / 2, PLINTH, h - WORKTOP, count(w, 1))
}

/** a bath: a tub of four walls and a floor, open to the top, so its hollow shows from above */
const bath: Builder = (m) => {
  const { w, d, h } = m
  const wall = 0.06
  m.box(-w / 2, w / 2, 0, 0.08, -d / 2, d / 2)
  m.box(-w / 2, -w / 2 + wall, 0, h, -d / 2, d / 2)
  m.box(w / 2 - wall, w / 2, 0, h, -d / 2, d / 2)
  m.box(-w / 2 + wall, w / 2 - wall, 0, h, -d / 2, -d / 2 + wall)
  m.box(-w / 2 + wall, w / 2 - wall, 0, h, d / 2 - wall, d / 2)
}

/** a shower tray with a thin glass screen down its +x side, full height, and its top rail */
const shower: Builder = (m) => {
  const { w, d, h } = m
  m.box(-w / 2, w / 2, 0, 0.05, -d / 2, d / 2)
  m.box(w / 2 - 0.01, w / 2, 0.05, h, -d / 2, d / 2)
  m.box(w / 2 - 0.02, w / 2, h - 0.02, h, -d / 2, d / 2)
}

/** a WC: a pedestal, an oval bowl open at the top with its floor seen through the seat, a cistern at the back */
const wc: Builder = (m) => {
  const { d } = m
  const rx = m.w / 2 - 0.02
  const rz = 0.27
  const cz = d / 2 - 0.02 - rz
  m.box(-0.12, 0.12, 0, 0.22, -0.1, cz) // the pedestal under the bowl
  m.shell(0, cz, rx, rz, 0.2, 0.42) // the bowl's wall, open at the top
  m.disc(0, cz, rx - 0.03, rz - 0.03, 0.2, 0.23) // its floor
  m.ring(0, cz, rx, rz, 0.44, 0.8) // the seat, a ring round the opening
  m.box(-0.18, 0.18, 0.2, 0.78, -d / 2, -d / 2 + 0.14) // the cistern at the back
}

const washingMachine: Builder = (m) => {
  const { w, d, h } = m
  m.box(-w / 2, w / 2, 0, h, -d / 2, d / 2 - 0.02)
  m.discZ(0, h / 2, Math.min(0.2, w / 2 - 0.05), d / 2 - 0.02, d / 2) // the round door
}

// v21: light fixtures (SPEC v21 21f). Each keeps its lit part (lens, diffuser, shade) in Massing.lit, so New can make it
// glow; Classic draws it in the piece's finish like the rest. The shade sizes are shared with litCentre below, which puts
// the fixture's light inside what glows.

/** a ceiling light's lens: its thickness at the bottom of the body */
const lensOf = (h: number) => Math.min(0.03, h / 2)
/** a pendant's shade, from the body's bottom up: no taller than the drop leaves room for the cord */
const pendantShadeOf = (h: number) => Math.min(0.22, h * 0.6)
/** a lamp's shade, down from the body's top */
const floorShadeOf = (h: number) => Math.min(0.35, h * 0.3)
const tableShadeOf = (h: number) => Math.min(0.22, h * 0.45)
/** a wall light's shade: a rounded drum in front of its back plate, from 20% to 90% of its height */
function wallShadeOf(d: number): { cz: number; rz: number } {
  const rz = Math.min(0.05, d * 0.35)
  return { cz: d / 2 - rz, rz }
}

/** a flat round housing against the ceiling, its lens below it */
const ceilingLight: Builder = (m) => {
  const { w, d, h } = m
  const lens = lensOf(h)
  m.disc(0, 0, w / 2, d / 2, lens, h)
  m.lit((l) => l.disc(0, 0, w / 2 - 0.02, d / 2 - 0.02, 0, lens))
}

/** a ceiling rose, a thin cord down to a drum shade at the bottom; the diffuser across the shade's underside glows */
const pendant: Builder = (m) => {
  const { w, d, h } = m
  const shade = pendantShadeOf(h)
  m.disc(0, 0, 0.05, 0.05, h - 0.02, h) // the rose
  m.disc(0, 0, 0.006, 0.006, shade, h - 0.02) // the cord
  m.disc(0, 0, w / 2, d / 2, shade - 0.01, shade) // the shade's crown
  m.shell(0, 0, w / 2, d / 2, 0, shade - 0.01) // its drum, open below
  m.lit((l) => l.disc(0, 0, w / 2 - 0.01, d / 2 - 0.01, 0.01, 0.02))
}

/** a back plate on the wall, a short arm, and a glowing drum shade */
const wallLight: Builder = (m) => {
  const { w, d, h } = m
  const { cz, rz } = wallShadeOf(d)
  m.box(-w * 0.3, w * 0.3, h * 0.3, h * 0.7, -d / 2, -d / 2 + 0.015) // the back plate
  m.box(-0.012, 0.012, h * 0.47, h * 0.53, -d / 2 + 0.015, cz) // the arm
  m.lit((l) => l.disc(0, cz, w / 2, rz, h * 0.2, h * 0.9))
}

/** a round foot, a pole, and a shade at the top that glows, with its bulb seen from above */
const floorLamp: Builder = (m) => {
  const { w, d, h } = m
  const shade = floorShadeOf(h)
  m.disc(0, 0, Math.min(0.15, w / 2), Math.min(0.15, d / 2), 0, 0.03)
  m.disc(0, 0, 0.012, 0.012, 0.03, h - shade)
  m.lit((l) => {
    l.shell(0, 0, w / 2, d / 2, h - shade, h)
    l.disc(0, 0, 0.03, 0.03, h - shade * 0.65, h - shade * 0.35)
  })
}

/** a round base, a short stem, and a glowing shade with its bulb */
const tableLamp: Builder = (m) => {
  const { w, d, h } = m
  const shade = tableShadeOf(h)
  m.disc(0, 0, Math.min(0.08, w / 2), Math.min(0.08, d / 2), 0, 0.04)
  m.disc(0, 0, 0.012, 0.012, 0.04, h - shade)
  m.lit((l) => {
    l.shell(0, 0, w / 2, d / 2, h - shade, h)
    l.disc(0, 0, 0.025, 0.025, h - shade * 0.65, h - shade * 0.3)
  })
}

/**
 * v21: where a fixture's light sits, in its own frame (x across, y up from the body's bottom, z back to front; not
 * mirrored), inside its lit part (SPEC v21 L6): a ceiling light just below its lens, a pendant and the lamps in their
 * shade, the wall light in its drum. Null for a kind that is no fixture.
 */
export function litCentre(piece: { kind: string; depth: number; height: number }): { x: number; y: number; z: number } | null {
  const { depth: d, height: h } = piece
  switch (piece.kind) {
    case 'ceiling-light':
      return { x: 0, y: -0.05, z: 0 }
    case 'pendant':
      return { x: 0, y: pendantShadeOf(h) / 2, z: 0 }
    case 'wall-light':
      return { x: 0, y: h * 0.55, z: wallShadeOf(d).cz }
    case 'floor-lamp':
      return { x: 0, y: h - floorShadeOf(h) / 2, z: 0 }
    case 'table-lamp':
      return { x: 0, y: h - tableShadeOf(h) / 2, z: 0 }
    default:
      return null
  }
}

/** a kind the table does not build (a newer save's): a plain box of its body */
const plainBox: Builder = (m) => {
  m.box(-m.w / 2, m.w / 2, 0, m.h, -m.d / 2, m.d / 2)
}

const BUILDERS: Record<FurnitureKind, Builder> = {
  'bed-single': bed,
  'bed-double': bed,
  'bed-queen': bed,
  'bed-king': bed,
  'bed-super-king': bed,
  'bedside-table': bedside,
  wardrobe,
  desk,
  'desk-chair': deskChair,
  'sofa-2': sofa(0.18),
  'sofa-3': sofa(0.18),
  'sofa-l': lSofa,
  armchair: sofa(0.14),
  'coffee-table': coffeeTable,
  'tv-unit': tvUnit,
  bookshelf,
  'dining-table-4': diningTable,
  'dining-table-6': diningTable,
  'dining-table-round': roundTable,
  'dining-chair': diningChair,
  'kitchen-run': kitchenRun,
  'wall-cabinet': wallCabinet,
  'tall-unit': tallUnit,
  fridge,
  island,
  wc,
  basin,
  bath,
  shower,
  'washing-machine': washingMachine,
  // v52: plants are grown, not built of parts (plants.ts); these are never asked for
  shrub: plainBox,
  'small-tree': plainBox,
  tree: plainBox,
  planter: plainBox,
  hedge: plainBox,
  'ceiling-light': ceilingLight,
  pendant,
  'wall-light': wallLight,
  'floor-lamp': floorLamp,
  'table-lamp': tableLamp,
}

/** the drawn body of a piece of a kind, in its own frame (see massing.ts) */
export function buildKindGeometry(piece: PlantInput & { marks?: readonly FurnitureMark[] }): BufferGeometry {
  if (isPlantKind(piece.kind)) return buildPlantGeometry(piece)
  const m = new Massing(piece.width, piece.depth, piece.height)
  const build = Object.hasOwn(BUILDERS, piece.kind) ? BUILDERS[piece.kind as FurnitureKind] : plainBox
  build(m, piece.marks ?? [])
  return m.build()
}
