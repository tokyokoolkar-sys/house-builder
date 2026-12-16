// v36 (SPEC v36 rule 13): what the cell editor draws: each part kind as a unit solid, a part's matrix, and the faded
// repeat's spots round the cell. Unit solids are 1 × 1 × 1 and centred, scaled by the part's sizes.
import type { RootState } from '@react-three/fiber'
import { BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, Euler, ExtrudeGeometry, Matrix4, Quaternion, RepeatWrapping, Shape, Vector3 } from 'three'
import { FACADE_PATTERN as L } from '../../../core/constants'
import type { CellPart, CellPartKind, FacadePattern, Vec2 } from '../../../core/types'

const DEG = Math.PI / 180

/** A prism's outline as a unit shape: its box stretched to 1 × 1 about the centre. */
function unitOutline(points: readonly Vec2[]): Shape {
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  const [w, h] = [x1 - x0 || 1, z1 - z0 || 1]
  const shape = new Shape()
  points.forEach((p, i) => {
    const [u, v] = [(p.x - x0) / w - 0.5, (p.z - z0) / h - 0.5]
    if (i === 0) shape.moveTo(u, v)
    else shape.lineTo(u, v)
  })
  shape.closePath()
  return shape
}

/**
 * A part kind as a unit solid. A wedge is a right triangle in plan, its slope from the back left edge to the front; a
 * cylinder stands on its axis (y); a prism is its outline extruded through its depth; a panel and a mesh are thin boxes.
 */
export function unitGeometry(kind: CellPartKind, outline?: readonly Vec2[]): BufferGeometry {
  switch (kind) {
    case 'cylinder':
      return new CylinderGeometry(0.5, 0.5, 1, 16)
    case 'wedge': {
      const shape = new Shape()
      shape.moveTo(-0.5, -0.5)
      shape.lineTo(0.5, -0.5)
      shape.lineTo(-0.5, 0.5)
      shape.closePath()
      const g = new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false })
      g.rotateX(Math.PI / 2)
      g.translate(0, 0.5, 0)
      g.computeVertexNormals()
      return g
    }
    case 'prism': {
      if (!outline || outline.length < 3) return new BoxGeometry(1, 1, 1)
      const g = new ExtrudeGeometry(unitOutline(outline), { depth: 1, bevelEnabled: false })
      g.translate(0, 0, -0.5)
      g.computeVertexNormals()
      return g
    }
    default:
      return new BoxGeometry(1, 1, 1)
  }
}


/** The part's own transform in the cell: its centre, its angles (three's 'XYZ' order) and its sizes. */
export function partMatrix(part: CellPart): Matrix4 {
  return new Matrix4().compose(
    new Vector3(part.x, part.y, part.z),
    new Quaternion().setFromEuler(new Euler(part.pitch * DEG, part.yaw * DEG, part.roll * DEG)),
    new Vector3(part.sx, part.sy, part.sz),
  )
}

/** How far the faded repeat reaches round the cell: about twice the cell's larger side each way, within limits. */
const REACH = 2
const MAX_ACROSS = 8
const MAX_UP = 10

/**
 * The faded copies' centres round the cell (the cell itself left out), laid out with the pattern's joints and its row
 * and column offsets: row j shifts along by j·rowOffset pitches and column i up by i·colOffset (each taken to within
 * half a pitch, so the repeat sits round the cell). No rules, no stretch.
 */
export function repeatSpots(pattern: Pick<FacadePattern, 'cell' | 'jointX' | 'jointY' | 'rowOffset' | 'colOffset'>): [number, number][] {
  const { w, h } = pattern.cell
  const px = w + pattern.jointX
  const py = h + pattern.jointY
  const reach = REACH * Math.max(w, h)
  const across = Math.min(MAX_ACROSS, Math.max(1, Math.ceil(reach / px)))
  const up = Math.min(MAX_UP, Math.max(1, Math.ceil(reach / py)))
  const near = (shift: number) => {
    const part = ((shift % 1) + 1) % 1
    return part > 0.5 ? part - 1 : part
  }
  const spots: [number, number][] = []
  for (let j = -up; j <= up; j++) {
    for (let i = -across; i <= across; i++) {
      if (i === 0 && j === 0) continue
      spots.push([(i + near(j * pattern.rowOffset)) * px, (j + near(i * pattern.colOffset)) * py])
    }
  }
  return spots
}

/** The sample face's size: the repeat's reach both ways, plus a cell. */
export function faceSize(pattern: Pick<FacadePattern, 'cell' | 'jointX' | 'jointY' | 'rowOffset' | 'colOffset'>): [number, number] {
  const spots = repeatSpots(pattern)
  const { w, h } = pattern.cell
  const xs = spots.map(([x]) => Math.abs(x))
  const ys = spots.map(([, y]) => Math.abs(y))
  return [2 * Math.max(0, ...xs) + w * 1.5, 2 * Math.max(0, ...ys) + h * 1.5]
}

/** The camera framed to the cell: from the front, a little up and to the right, the cell and some repeat in view. */
export function frameCamera(cell: { w: number; h: number; d: number }) {
  const span = Math.max(cell.w, cell.h, cell.d)
  const distance = span * 6
  const length = Math.hypot(0.35, 0.25, 1)
  const position: [number, number, number] = [(0.35 / length) * distance, (0.25 / length) * distance, cell.d / 2 + distance / length]
  return { position, fov: 35, near: span / 200, far: distance * 60 }
}

const TILE = 64
/** a mesh's weave, metres a strand to the next */
const MESH_PITCH = 0.01

/**
 * A sheet's see-through pattern as an alpha map (white solid, black open), one tile a pitch: a panel's round or square
 * holes sized so the open share is `open`, or a mesh's weave, half open. Repeated over the part's sizes.
 */
export function sheetTexture(kind: CellPartKind, sx: number, sy: number, holes?: CellPart['holes']): CanvasTexture | null {
  if ((kind !== 'panel' && kind !== 'mesh') || typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = TILE
  const g = canvas.getContext('2d')
  if (!g) return null
  if (kind === 'panel' && !holes) return null
  const pitch = kind === 'panel' && holes ? holes.pitch : MESH_PITCH
  if (kind === 'panel' && holes) {
    g.fillStyle = '#fff'
    g.fillRect(0, 0, TILE, TILE)
    g.fillStyle = '#000'
    const open = Math.min(L.holeOpen.max, Math.max(0, holes.open))
    if (holes.shape === 'square') {
      const side = TILE * Math.sqrt(open)
      g.fillRect((TILE - side) / 2, (TILE - side) / 2, side, side)
    } else {
      g.beginPath()
      g.arc(TILE / 2, TILE / 2, TILE * Math.sqrt(open / Math.PI), 0, Math.PI * 2)
      g.fill()
    }
  } else {
    // Two strands a tile, each 29 % of it, cross to cover half of it.
    g.fillStyle = '#000'
    g.fillRect(0, 0, TILE, TILE)
    g.fillStyle = '#fff'
    const strand = TILE * (1 - Math.SQRT1_2)
    g.fillRect(0, (TILE - strand) / 2, TILE, strand)
    g.fillRect((TILE - strand) / 2, 0, strand, TILE)
  }
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(Math.max(1, sx / pitch), Math.max(1, sy / pitch))
  return texture
}

/**
 * Holds the view's camera still (a point or the gizmo dragged) or lets it go. Whatever holds it lets it go when it goes,
 * a drag cut short by a Delete or an undo included, so the camera is never left stuck.
 */
export function orbit(get: () => RootState, on: boolean): void {
  const controls = get().controls as unknown as { enabled: boolean } | null
  if (controls) controls.enabled = on
}
