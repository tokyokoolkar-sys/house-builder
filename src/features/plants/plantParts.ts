// v52: grown plants put together into one body (SPEC v52 rules 2, 5): a planter's clay box with its planting. No three.js.
import { mixSeed } from '../../core/random'
import { drawBox, linear, plantBody, type PlantBody, type PlantMesh, type PlantSpec } from './plantBody'

/** What is to be grown: a plant, or a planter with its planting. */
export interface PlantOrder {
  planter: boolean
  spec: PlantSpec
}
export const grownBody = ({ planter, spec }: PlantOrder): PlantBody => (planter ? planterBody(spec) : plantBody(spec))

const CLAY_BOX = linear('#b98a6c')
const SOIL = linear('#6f6350')

/** One mesh of several, each moved to its place. */
export function joined(parts: readonly { mesh: PlantMesh; x: number; y: number; z: number }[]): PlantMesh {
  const vertices = parts.reduce((sum, { mesh }) => sum + mesh.position.length, 0)
  const corners = parts.reduce((sum, { mesh }) => sum + mesh.index.length, 0)
  const all: PlantMesh = { position: new Float32Array(vertices), normal: new Int8Array(vertices), color: new Uint8Array(vertices), index: new Uint32Array(corners) }
  let [at, corner] = [0, 0]
  for (const { mesh, x, y, z } of parts) {
    all.normal.set(mesh.normal, at)
    all.color.set(mesh.color, at)
    for (let i = 0; i < mesh.position.length; i += 3) {
      all.position[at + i] = mesh.position[i] + x
      all.position[at + i + 1] = mesh.position[i + 1] + y
      all.position[at + i + 2] = mesh.position[i + 2] + z
    }
    for (let i = 0; i < mesh.index.length; i++) all.index[corner + i] = mesh.index[i] + at / 3
    at += mesh.position.length
    corner += mesh.index.length
  }
  return all
}

/** the share of a planter's height that is its box, and its rim's thickness, metres */
const BOX_HIGH = 0.5
const RIM = 0.025
/** as many plants as ever stand in one planter */
const PLANTED_MOST = 6

/** A planter: a clay box with a rim, and in it a row of plants of one shape, each from a seed of its own. */
export function planterBody({ form, seed, width, depth, height, weight }: PlantSpec): PlantBody {
  const high = height * BOX_HIGH
  const rim = Math.min(RIM, width / 6, depth / 6)
  const box = [
    drawBox(width, depth, high, CLAY_BOX),
    // The soil: a second, smaller top a hair above the box's own, so that the two never fight for the same pixels.
    drawBox(width - 2 * rim, depth - 2 * rim, Math.min(height, high * 1.001 + 1e-3), SOIL),
  ].map((mesh) => ({ mesh, x: 0, y: 0, z: 0 }))
  // Along its longer side, each plant about as wide as the planter is deep, or as it is itself high.
  const along = width >= depth
  const [long, short] = along ? [width - 2 * rim, depth - 2 * rim] : [depth - 2 * rim, width - 2 * rim]
  const room = height - high
  const count = Math.max(1, Math.min(PLANTED_MOST, Math.round(long / Math.max(short, room * 1.2))))
  const each = long / count
  const plants = Array.from({ length: count }, (_, i) => {
    const at = (i + 0.5) * each - long / 2
    const spec: PlantSpec = { form, seed: i === 0 ? seed : mixSeed(seed, i), width: along ? each : short, depth: along ? short : each, height: room, weight: count > 2 && weight === 'full' ? 'half' : weight }
    return { body: plantBody(spec), x: along ? at : 0, y: high, z: along ? 0 : at }
  })
  return {
    mesh: joined([...box, ...plants.map(({ body, ...at }) => ({ mesh: body.mesh, ...at }))]),
    hull: joined([box[0], ...plants.map(({ body, ...at }) => ({ mesh: body.hull, ...at }))]),
    stems: [],
  }
}
