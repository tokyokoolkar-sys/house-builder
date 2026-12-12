// v19: a plant's drawn body (SPEC v19 rule 8), in the piece's frame as every kind's (see massing.ts): bottom at
// y = 0, centred on x and z, inside the w × d × h box. One merged geometry, its fixed colours in a colour attribute,
// so one material draws the whole piece. Foliage is rounded blobs (scaled icosahedra), a trunk and a planter are boxes.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, IcosahedronGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { PLANT_COLORS, trunkSize } from '../plants'

type Paint = keyof typeof PLANT_COLORS
const COLOR = new Color()

/** a part with one colour in every vertex; unindexed, so boxes and blobs merge */
function painted(geometry: BufferGeometry, paint: Paint): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry
  // Color reads the hex as sRGB and keeps it linear, as vertex colours are read.
  COLOR.set(PLANT_COLORS[paint])
  const count = flat.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) colors.set([COLOR.r, COLOR.g, COLOR.b], i * 3)
  flat.setAttribute('color', new BufferAttribute(colors, 3))
  return flat
}

class Plant {
  readonly parts: BufferGeometry[] = []
  constructor(
    readonly w: number,
    readonly d: number,
    readonly h: number,
  ) {}

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, paint: Paint): void {
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return
    const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0)
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    this.parts.push(painted(g, paint))
  }

  /** a rounded blob centred at (cx, cz) on the plan, from y0 to y1, its radii held inside the body */
  blob(cx: number, cz: number, rx: number, rz: number, y0: number, y1: number): void {
    const x = Math.min(rx, this.w / 2 - Math.abs(cx))
    const z = Math.min(rz, this.d / 2 - Math.abs(cz))
    const lo = Math.max(0, y0)
    const hi = Math.min(this.h, y1)
    if (x < 1e-4 || z < 1e-4 || hi - lo < 1e-4) return
    const g = new IcosahedronGeometry(1, 1)
    g.scale(x, (hi - lo) / 2, z)
    g.translate(cx, (lo + hi) / 2, cz)
    this.parts.push(painted(g, 'foliage'))
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.parts) ?? new BufferGeometry()
    merged.computeBoundingBox()
    merged.computeBoundingSphere()
    return merged
  }
}

/** a shrub: a clump of three overlapping blobs */
function shrub(p: Plant): void {
  const { w, d, h } = p
  p.blob(0, 0, w * 0.4, d * 0.4, 0, h)
  p.blob(-w * 0.2, -d * 0.05, w * 0.3, d * 0.32, 0, h * 0.78)
  p.blob(w * 0.18, d * 0.1, w * 0.32, d * 0.32, 0, h * 0.72)
}

/** a tree: a square trunk at the centre, under a canopy of two stacked blobs as wide and deep as the body */
function tree(p: Plant, trunk: number, canopyFrom: number): void {
  const { w, d, h } = p
  const t = Math.min(trunk, w, d) / 2
  p.box(-t, t, 0, h * (canopyFrom + 0.15), -t, t, 'trunk')
  p.blob(0, 0, w / 2, d / 2, h * canopyFrom, h * 0.85)
  p.blob(0, 0, w * 0.34, d * 0.34, h * (canopyFrom + 0.3), h)
}

/** a planter: a terracotta box, its top a mound of green */
function planter(p: Plant): void {
  const { w, d, h } = p
  const rim = Math.min(0.03, w / 4, d / 4)
  p.box(-w / 2, w / 2, 0, h * 0.8, -d / 2, d / 2, 'terracotta')
  p.box(-w / 2 + rim, w / 2 - rim, h * 0.78, h * 0.82, -d / 2 + rim, d / 2 - rim, 'soil')
  p.blob(0, 0, w / 2 - rim, d / 2 - rim, h * 0.7, h)
}

/** The drawn body of a plant kind, or null for a kind that is not one. */
export function buildPlantGeometry(piece: { kind: string; width: number; depth: number; height: number }): BufferGeometry | null {
  const p = new Plant(piece.width, piece.depth, piece.height)
  if (piece.kind === 'shrub') shrub(p)
  else if (piece.kind === 'tree' || piece.kind === 'small-tree') tree(p, trunkSize(piece.kind)!, piece.kind === 'tree' ? 0.3 : 0.35)
  else if (piece.kind === 'planter') planter(p)
  else return null
  return p.build()
}
