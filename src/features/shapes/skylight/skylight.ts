// The glass in a hole through a roof (SPEC v50 rule 15): which holes have it, and its frame and panes, made from the
// hole's own outline in the shape's own frame, so they lie in the roof's top as the hole does. Pure.
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping'
import { ExtrudeGeometry, Path, Shape, Vector2, type BufferGeometry } from 'three'
import { signedArea } from '../../../core/geometry'
import type { FreeShape, GlassUnit } from '../../../core/types'
import { glassUnitData, type GlassUnitData } from '../../../scene/gi/glass/unitData'
import { drawnUnit } from '../../glass/glassUnit'
import { glassUVs } from '../../glass/uv'
import { slopeSolid } from '../flat'
import { prismOutline } from '../geometry'

type Skylight = Pick<FreeShape, 'mode' | 'host' | 'through' | 'open'>

/** Whether it is a hole right through a roof, which may have glass: a cut that belongs to no roof never has. */
export const isRoofHole = ({ mode, host, through }: Skylight): boolean => mode === 'cut' && host?.kind === 'roof' && through !== undefined

export const isGlazed = (shape: Skylight): boolean => isRoofHole(shape) && !shape.open

/** A roof's glass is double until it is changed; a window's with no unit of its own is Thin. */
const USUAL_UNIT: GlassUnit = { kind: 'double' }
export const skylightUnit = ({ unit }: Pick<FreeShape, 'unit'>): GlassUnit => unit ?? USUAL_UNIT

/** the frame's width all round, inside the hole, metres */
export const SKYLIGHT_FRAME = 0.04
/** the frame's depth, metres: within the thinnest roof (roofGeometry SLOPE_THICKNESS) */
export const SKYLIGHT_DEPTH = 0.06
/** how far the frame stands out of the roof, metres */
const PROUD = 0.015
/** the panes reach this far into the frame, so their edges are not seen, metres */
const SEAT = 0.005

const ring = (points: readonly Vector2[]): Polygon => [points.map(({ x, y }): [number, number] => [x, y])]
const vectors = (points: readonly [number, number][]) => points.slice(0, -1).map(([x, y]) => new Vector2(x, y))

/** the clipper now and then loses its way in an outline and throws, or gives back too little; turned a little it does not, radians */
const TURNS = [0, 0.37, 1.13, 2.02, 2.71]

/** What of an outline is further than `width` from its edges: one ring, more where a narrow neck closes, none when it is all narrower. */
export function innerRings(outline: readonly Vector2[], width: number): Vector2[][] {
  const about = new Vector2()
  for (const turn of TURNS) {
    const rings = insideOf(outline.map((p) => p.clone().rotateAround(about, turn)), width)
    if (rings) return rings.map((points) => points.map((p) => p.rotateAround(about, -turn)))
  }
  return []
}

const areaOf = (points: readonly Vector2[]): number => Math.abs(signedArea(points.map(({ x, y }) => ({ x, z: y }))))

/** innerRings as the clipper has it; null where that failed. */
function insideOf(outline: readonly Vector2[], width: number): Vector2[][] | null {
  // No more than each edge's band can go.
  const least = outline.reduce((left, a, i) => left - (a.distanceTo(outline[(i + 1) % outline.length]) + 2 * width) * width, areaOf(outline))
  // Each edge as a band that wide on both sides, past its ends by as much, so a corner that points in is mitred too.
  const bands = outline.map((a, i): Polygon => {
    const b = outline[(i + 1) % outline.length]
    const along = b.clone().sub(a).setLength(width)
    const out = new Vector2(-along.y, along.x)
    const [from, to] = [a.clone().sub(along), b.clone().add(along)]
    return ring([from.clone().sub(out), to.clone().sub(out), to.clone().add(out), from.clone().add(out)])
  })
  let left: MultiPolygon
  try {
    left = polygonClipping.difference(ring(outline), ...bands)
  } catch {
    return null
  }
  const rings = left.map(([outer]) => vectors(outer))
  return rings.reduce((sum, points) => sum + areaOf(points), 0) < least - 1e-6 ? null : rings
}

/** A flat outline made `depth` thick about `z`, square to the roof through and through; `lean` metres sideways for each metre up. */
function slab(outline: readonly Vector2[], holes: readonly Vector2[][], z: number, depth: number, lean: Vector2): BufferGeometry {
  const shape = new Shape([...outline])
  shape.holes = holes.map((hole) => new Path([...hole]))
  const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, z - depth / 2)
  if (lean.x || lean.y) {
    const position = geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) position.setXY(i, position.getX(i) + lean.x * position.getZ(i), position.getY(i) + lean.y * position.getZ(i))
    geometry.computeVertexNormals()
  }
  return geometry
}

export interface SkylightParts {
  /** none in a hole too narrow for one: its pane fills it */
  frame: BufferGeometry | null
  /** each with what the traced glass reads of it (unitData.ts), its key the shape's own */
  panes: { geometry: BufferGeometry; unit: GlassUnitData }[]
}

/** The frame and panes of a glazed hole, in the shape's own frame (shapePose). */
export function skylightParts(shape: FreeShape): SkylightParts {
  const outline = prismOutline(shape.outline ?? [])
  const slope = slopeSolid(shape)
  // In a plumb hole they are cut to its plumb sides.
  const lean = slope?.upright ? new Vector2(slope.up.x / slope.up.z, slope.up.y / slope.up.z) : new Vector2()
  const middle = PROUD - SKYLIGHT_DEPTH / 2
  const kind = skylightUnit(shape)
  const drawn = drawnUnit(kind, SKYLIGHT_DEPTH)
  const glass = drawn.panes.reduce((sum, pane) => sum + pane.depth, 0)
  const [open, seats] = [innerRings(outline, SKYLIGHT_FRAME), innerRings(outline, SKYLIGHT_FRAME - SEAT)]
  const framed = open.length > 0 && seats.length > 0
  return {
    frame: framed ? slab(outline, open, middle, SKYLIGHT_DEPTH, lean) : null,
    panes: (framed ? seats : [outline]).flatMap((pane, i) =>
      drawn.panes.map(({ z, depth }) => ({ geometry: glassUVs(slab(pane, [], middle + z, depth, lean)), unit: glassUnitData(`skylight:${shape.id}:${i}`, kind.kind, z, drawn.depth, glass) })),
    ),
  }
}
