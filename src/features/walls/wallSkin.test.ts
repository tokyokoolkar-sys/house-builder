// v42 phase 4 (SPEC v42 P1, P2): a wall's ends and top are faces of their own, named alike by both ways a wall is
// drawn (boxes, prisms), wearing their own paint or, unpainted, the outside face's at each height, a texture laid on
// them in metres. The jambs, sills and heads of openings, and the top of a lower band under the next, stay as they were.
import { describe, expect, it } from 'vitest'
import { WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Side, Wall, WallFinish } from '../../core/types'
import { prismSurfaces, wallPrisms, type Surface } from './footprint'
import { wallJoins } from './joins'
import { addOpening, docWith, wall as plainWall } from './testDocs'
import { skinSide } from './thickness'
import { boxesFor, boxSkin, wallSkin } from './wallShape'

const SAGE: WallFinish = { kind: 'plaster', color: 'sage' }
const INK: WallFinish = { kind: 'plaster', color: 'ink' }
const BRICK: WallFinish = { kind: 'brick', color: '#9a5a44', texture: { id: 'red_brick_03', scale: 1, turn: 0 } }
const OAK: WallFinish = { kind: 'wood', color: '#8a6a4a' }
const CHALK = DEFAULT_FINISH.wall()
const key = (f: WallFinish) => JSON.stringify(f)

/** A lone 4 m wall along x, side A (left) sage, side B (right) ink. */
const lone = (fields: Partial<Wall> = {}): Wall => ({ ...plainWall('w', [0, 0, 4, 0]), finish: { left: SAGE, right: INK }, ...fields })
const withBand = (side: Side, finish: WallFinish, height = 1): Partial<Wall> => ({ band: { [side]: { height, finish } } })

const heights = (s: Surface) => s.positions.filter((_, i) => i % 3 === 1)
const us = (s: Surface) => s.uvs.filter((_, i) => i % 2 === 0)
const vs = (s: Surface) => s.uvs.filter((_, i) => i % 2 === 1)
const span = (values: number[]) => Math.max(...values) - Math.min(...values)

describe('wallPrisms names the ends and the top (SPEC v42 P2)', () => {
  it('a lone wall: the faces at its two ends are ends; a door’s jambs and a window’s sill and head are not', () => {
    const doc = addOpening(addOpening(docWith({ w: [0, 0, 4, 0] }), 'd', 'w', 1.2, 'door'), 'n', 'w', 2.8, 'windowSmall')
    const prisms = wallPrisms(doc.walls.w, Object.values(doc.openings), WALL_HEIGHT, [0, 0])
    const corners = prisms.flatMap((p) => p.corners)
    const ends = corners.filter((c) => c.face === 'end').map((c) => c.s ?? 0)
    expect(ends.some((s) => Math.abs(s) < 1e-9)).toBe(true)
    expect(ends.some((s) => Math.abs(s - 4) < 1e-9)).toBe(true)
    expect(ends.every((s) => Math.abs(s) < 1e-9 || Math.abs(s - 4) < 1e-9)).toBe(true)
    // The jambs: chalk faces, all inside the wall's length.
    const jambs = corners.filter((c) => c.face === 'chalk')
    expect(jambs.length).toBeGreaterThan(0)
    expect(jambs.every((c) => (c.s ?? 0) > 1e-6 && (c.s ?? 0) < 4 - 1e-6)).toBe(true)
    // The top: every piece reaching the wall's height; the piece under the window (its sill) is not a top.
    for (const prism of prisms) expect(prism.topFace === 'top').toBe(prism.top >= WALL_HEIGHT - 1e-9)
    expect(prisms.some((p) => p.top < WALL_HEIGHT - 1e-6 && p.bottom === 0 && p.topFace === undefined)).toBe(true)
  })

  it('a round window touching a free end: the end beside its curve is still an end (review)', () => {
    const doc = addOpening(docWith({ w: [0, 0, 4, 0] }), 'o', 'w', 3.6, 'windowSmall')
    doc.openings.o = { ...doc.openings.o, shape: 'round', width: 0.8, height: 0.8, sill: 0.6 }
    const corners = wallPrisms(doc.walls.w, Object.values(doc.openings), WALL_HEIGHT, [0, 0]).flatMap((p) => p.corners)
    const atB = corners.filter((c) => (c.s ?? 0) > 4 - 1e-3)
    expect(atB.filter((c) => c.face === 'chalk')).toEqual([])
    // The pieces under and over the window's curve, each with its end face.
    expect(atB.filter((c) => c.face === 'end')).toHaveLength(2)
  })

  it('a joined corner: the faces its join cuts are ends too', () => {
    const doc = docWith({ p: [0, 0, 4, 0], q: [4, 0, 4, 3] })
    const walls = Object.values(doc.walls)
    const joins = wallJoins(walls)
    for (const w of walls) {
      const corners = wallPrisms(w, [], WALL_HEIGHT, joins.get(w.id)!).flatMap((p) => p.corners)
      expect(corners.some((c) => c.face === 'chalk')).toBe(false)
      expect(corners.filter((c) => c.face === 'end').length).toBeGreaterThanOrEqual(2)
    }
  })

  it('a lower band’s top, under the rest of the wall, is not a top', () => {
    const prisms = wallPrisms(lone(withBand('left', BRICK)), [], WALL_HEIGHT, [0, 0])
    expect(prisms.some((p) => Math.abs(p.top - 1) < 1e-9 && p.topFace === undefined)).toBe(true)
  })
})

describe('what the ends and top wear (SPEC v42 P1)', () => {
  const surfacesOf = (w: Wall, side: Side) => prismSurfaces(wallPrisms(w, [], WALL_HEIGHT, [0, 0]), w, wallSkin(w, side))
  const wearing = (surfaces: Surface[], finish: WallFinish) => surfaces.find((s) => key(s.finish) === key(finish))

  it('unpainted, the outside face’s finish: no chalk is left', () => {
    const surfaces = surfacesOf(lone(), 'right')
    // Only the bottom, which stands on what holds it up, is chalk.
    expect(Math.max(...heights(wearing(surfaces, CHALK)!))).toBe(0)
    // Ink is side B's, and now the ends' and the top's too: it rises above the faces' own corners at both ends.
    expect(span(heights(wearing(surfaces, INK)!))).toBeCloseTo(WALL_HEIGHT)
  })

  it('unpainted, an end wears the outside’s lower band where the band is, and the side above it', () => {
    const w = lone(withBand('right', BRICK))
    const surfaces = surfacesOf(w, 'right')
    const brick = wearing(surfaces, BRICK)!
    expect(Math.max(...heights(brick))).toBeCloseTo(1)
    expect(Math.min(...heights(wearing(surfaces, INK)!))).toBeCloseTo(1)
  })

  it('painted, its own finish at every height', () => {
    const w = lone({ ...withBand('right', BRICK), ends: OAK, top: SAGE })
    const surfaces = surfacesOf(w, 'right')
    const oak = wearing(surfaces, OAK)!
    expect(Math.min(...heights(oak))).toBeCloseTo(0)
    expect(Math.max(...heights(oak))).toBeCloseTo(WALL_HEIGHT)
  })

  it('left without a skin (a stand-in body), they are chalk as before', () => {
    const w = lone()
    const surfaces = prismSurfaces(wallPrisms(w, [], WALL_HEIGHT, [0, 0]), w)
    expect(wearing(surfaces, CHALK)).toBeDefined()
  })

  it('a texture is laid on them in metres: across an end its thickness, along the top its length', () => {
    const w = lone({ ends: OAK, top: BRICK })
    const surfaces = surfacesOf(w, 'left')
    const ends = wearing(surfaces, OAK)!
    expect(span(us(ends))).toBeCloseTo(WALL_THICKNESS)
    expect(span(vs(ends))).toBeCloseTo(WALL_HEIGHT)
    const top = wearing(surfaces, BRICK)!
    expect(span(us(top))).toBeCloseTo(4)
    expect(span(vs(top))).toBeCloseTo(WALL_THICKNESS)
  })
})

describe('boxSkin: the same faces on the box-built wall (SPEC v42 P2)', () => {
  it('only the boxes at the wall’s ends have end faces, and only the boxes reaching the top a top', () => {
    const doc = addOpening(addOpening(docWith({ w: [0, 0, 4, 0] }), 'd', 'w', 1.2, 'door'), 'n', 'w', 2.8, 'windowSmall')
    const ends = [0.075, -0.075] as const
    const boxes = boxesFor(doc.walls.w, Object.values(doc.openings), WALL_HEIGHT, [...ends])
    const skins = boxes.map((box) => ({ box, ...boxSkin(box, 4, [...ends], WALL_HEIGHT) }))
    expect(skins.filter((b) => b.minus).every((b) => Math.abs(b.box.from + 0.075) < 1e-9)).toBe(true)
    expect(skins.filter((b) => b.plus).every((b) => Math.abs(b.box.to - (4 - 0.075)) < 1e-9)).toBe(true)
    expect(skins.some((b) => b.minus) && skins.some((b) => b.plus)).toBe(true)
    for (const b of skins) expect(b.top).toBe(b.box.top >= WALL_HEIGHT - 1e-9)
    // The window's sill box and the boxes beside the openings: no end, no top.
    expect(skins.some((b) => !b.minus && !b.plus && !b.top)).toBe(true)
  })
})

describe('skinSide: the side the unpainted ends and top follow (SPEC v42 P1)', () => {
  it('the side with no room beside it; side A on a lone wall or a partition', () => {
    // s runs from x 4 to 0, so its left normal points into the rooms (+z): its outside is its right.
    const doc = docWith({ s: [4, 0, 0, 0], e: [4, 0, 4, 3], n: [4, 3, 0, 3], wst: [0, 3, 0, 0], mid: [2, 0, 2, 3] })
    expect(skinSide(doc, doc.walls.s)).toBe('right')
    expect(skinSide(doc, doc.walls.n)).toBe('left')
    expect(skinSide(doc, doc.walls.mid)).toBe('left')
    const alone = docWith({ w: [0, 0, 4, 0] })
    expect(skinSide(alone, alone.walls.w)).toBe('left')
  })
})
