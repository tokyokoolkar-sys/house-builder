// A dormer's meshes as geometry (SPEC v17 rule 12): its cheeks and gable, its roof slabs and its window's parts, from
// the parts dormers.ts works out. Pure.
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import type { Dormer, OpeningSpec } from '../../core/types'
import { uprightFaceUVs } from '../finishes/uv'
import { openingParts, type OpeningPart, type OpeningSite } from '../openings/openingModel'
import { DORMER_WALL, type DormerCorner, type DormerParts, type DormerShape } from './dormers'
import { SHINGLE_TILE } from './roofGeometry'

type V3 = { x: number; y: number; z: number }
const v = (p: V3) => new Vector3(p.x, p.y, p.z)

/**
 * A convex face pushed through by `through` as a closed solid, its triangles wound to face out (away from its middle).
 * Positions only, three a triangle.
 */
function prism(face: readonly DormerCorner[], through: Vector3): number[] {
  const near = face.map(v)
  const far = near.map((p) => p.clone().add(through))
  const middle = [...near, ...far].reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(near.length * 2)
  const out: number[] = []
  const triangle = (a: Vector3, b: Vector3, c: Vector3) => {
    const normal = b.clone().sub(a).cross(c.clone().sub(a))
    if (normal.lengthSq() < 1e-14) return
    const centre = a.clone().add(b).add(c).divideScalar(3)
    const [p, q, r] = normal.dot(centre.sub(middle)) < 0 ? [a, c, b] : [a, b, c]
    out.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z)
  }
  for (let k = 1; k + 1 < near.length; k++) {
    triangle(near[0], near[k], near[k + 1])
    triangle(far[0], far[k], far[k + 1])
  }
  near.forEach((p, i) => {
    const j = (i + 1) % near.length
    triangle(p, near[j], far[j])
    triangle(p, far[j], far[i])
  })
  return out
}

function geometryOf(positions: number[]): BufferGeometry {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2))
  geometry.computeVertexNormals()
  return geometry
}

/** The cheeks and the front's gable, their texture laid in metres. */
export function dormerWallGeometry(parts: DormerParts): BufferGeometry {
  return uprightFaceUVs(geometryOf(parts.walls.flatMap(({ outline, through }) => prism(outline, new Vector3(through.x, 0, through.z)))))
}

/** The dormer's roof slabs, their shingle running along each slope and down it, in SHINGLE_TILE units. */
export function dormerRoofGeometry(parts: DormerParts, shape: DormerShape): BufferGeometry {
  const geometry = geometryOf(parts.roofs.flatMap(({ top, drop }) => prism(top, new Vector3(0, -drop, 0))))
  const position = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  // A gable's slopes fall across the front, its ridge running back; a shed's one slope falls to the front.
  const [along, down] = shape.ridge ? [shape.back, shape.side] : [shape.side, shape.back]
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    uv.setXY(i, (x * along.x + z * along.z) / SHINGLE_TILE, Math.hypot(x * down.x + z * down.z, y) / SHINGLE_TILE)
  }
  uv.needsUpdate = true
  return geometry
}

/** Where the window's frame stands in the front: centred in it, as deep as it is and a little more. */
const WINDOW_SITE: OpeningSite = {
  frameDepth: DORMER_WALL + 0.02,
  frameZ: 0,
  leafZ: { left: 0, right: 0 },
  ledge: { z: 0, depth: DORMER_WALL + 0.1 },
}

/** The window's parts, as an opening of the dormer's style and panes draws them, filling the front. */
export function dormerWindowParts(dormer: Dormer, parts: DormerParts): OpeningPart[] {
  const spec: OpeningSpec = { width: parts.window.width, height: parts.window.height, sill: 0, fill: 'glass', style: dormer.windowStyle, panes: dormer.panes }
  return openingParts(spec, false, WINDOW_SITE)
}
