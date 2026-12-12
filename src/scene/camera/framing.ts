// The sums behind Plan and Elevation's cameras (SPEC v14 rules 7 and 8): how wide Plan starts, what the whole house
// takes up, how Elevation frames it from each side, and where its level marks go.
import { Box3, Vector3 } from 'three'
import { bottomOf, hasLevelAbove, levelBase, levelTop, stairRise, wallTop } from '../../core/levels'
import type { HouseDoc, Vec2 } from '../../core/types'
import { houseView } from '../../core/view'
import type { ElevationSide } from '../../core/ui'
import { roofGeometry } from '../../features/roofs/roofGeometry'
import { polyline } from '../../features/walls/arc'

/** Plan shows at least this many metres across, and at most this many (SPEC v14 rule 7). */
export const PLAN_MIN_WIDTH = 4
export const PLAN_MAX_WIDTH = 120
/** how high over the active level's floor Plan's camera stands; an orthographic view does not change with it */
export const PLAN_EYE = 60
/** Elevation's margin round the house, as a share of its size on each side */
export const ELEVATION_MARGIN = 0.1
/** where Elevation's ground line sits, as a share of the screen's height from its bottom */
export const ELEVATION_GROUND = 0.08
/** how far back from the house Elevation's camera stands; an orthographic view does not change with it */
const ELEVATION_DISTANCE = 150
/** the level lines run this far past the house on each side */
export const MARK_REACH = 1
/** the room a level's label takes, in pixels, left of the house: Elevation's frame keeps it on screen */
export const MARK_LABEL_PX = 56
/** the ground line runs this far each way, past any frame the zoom allows */
const GROUND_REACH = 400

/** The metres across an orbit camera sees at its orbit centre: the visible width at that distance. */
export function orbitWidth(distance: number, fovDeg: number, aspect: number): number {
  return 2 * distance * Math.tan((fovDeg * Math.PI) / 360) * aspect
}

/** Plan's zoom (pixels per metre) for this width across, held between PLAN_MIN_WIDTH and PLAN_MAX_WIDTH. */
export function planZoom(widthPx: number, metres: number): number {
  const [min, max] = planZoomLimits(widthPx)
  return Math.min(max, Math.max(min, widthPx / metres))
}

/** The zoom range that keeps Plan between PLAN_MIN_WIDTH and PLAN_MAX_WIDTH across. */
export const planZoomLimits = (widthPx: number): [min: number, max: number] => [widthPx / PLAN_MAX_WIDTH, widthPx / PLAN_MIN_WIDTH]

/** The whole house as a box: every level's walls, roofs, floors, columns and stairs, from the ground up. */
export interface HouseBox {
  min: Vec2
  max: Vec2
  top: number
}

/** The box round everything in the house as shown (repeat copies too); round the lot's middle when it is empty. */
export function houseBox(stored: HouseDoc): HouseBox {
  const doc = houseView(stored)
  const points: Vec2[] = []
  let top = 0
  for (const wall of Object.values(doc.walls)) {
    points.push(...polyline(wall))
    top = Math.max(top, levelBase(doc, wall.levelId) + wallTop(doc, wall))
  }
  for (const floor of Object.values(doc.floors)) {
    points.push(...floor.nodes)
    top = Math.max(top, levelBase(doc, floor.levelId) + floor.height)
  }
  for (const column of Object.values(doc.columns)) {
    const half = column.width / 2
    points.push({ x: column.at.x - half, z: column.at.z - half }, { x: column.at.x + half, z: column.at.z + half })
    top = Math.max(top, levelBase(doc, column.levelId) + bottomOf(column) + column.height)
  }
  for (const stair of Object.values(doc.stairs)) {
    points.push(stair.at)
    top = Math.max(top, levelBase(doc, stair.levelId) + bottomOf(stair) + stairRise(doc, stair))
  }
  // A roof reaches past its outline (overhangs) and above its level (the ridge): its drawn geometry says how far.
  for (const roof of Object.values(doc.roofs)) {
    const geometry = roofGeometry(roof, levelTop(doc, roof.levelId), hasLevelAbove(doc, roof.levelId))
    geometry.computeBoundingBox()
    const box = geometry.boundingBox ?? new Box3()
    geometry.dispose()
    if (box.isEmpty()) continue
    points.push({ x: box.min.x, z: box.min.z }, { x: box.max.x, z: box.max.z })
    top = Math.max(top, box.max.y)
  }
  if (points.length === 0) return { min: { x: -4, z: -4 }, max: { x: 4, z: 4 }, top: 3 }
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  return { min: { x: Math.min(...xs), z: Math.min(...zs) }, max: { x: Math.max(...xs), z: Math.max(...zs) }, top: Math.max(top, 1) }
}

/** Where Elevation's camera stands from the house, per side: 0 at +z, 1 at +x, 2 at -z, 3 at -x (SPEC v14 rule 3). */
export const ELEVATION_FROM: Record<ElevationSide, Vec2> = { 0: { x: 0, z: 1 }, 1: { x: 1, z: 0 }, 2: { x: 0, z: -1 }, 3: { x: -1, z: 0 } }

/** The screen's right, on the ground, looking at the house from this side. */
export function elevationRight(side: ElevationSide): Vec2 {
  const from = ELEVATION_FROM[side]
  // Looking along -from, right is that direction turned clockwise seen from above.
  return { x: from.z, z: -from.x }
}

/** The house's extent along the screen's right from this side: [left, right] in metres along it. */
function alongRight(box: HouseBox, side: ElevationSide): [number, number] {
  const right = elevationRight(side)
  const along = [box.min.x, box.max.x].flatMap((x) => [box.min.z, box.max.z].map((z) => x * right.x + z * right.z))
  return [Math.min(...along), Math.max(...along)]
}

export interface ElevationFrame {
  /** what the camera looks at: the screen's centre */
  target: Vector3
  position: Vector3
  /** metres across the screen */
  width: number
}

/**
 * The camera that frames the whole house from this side: the house with ELEVATION_MARGIN round it, the ground line
 * ELEVATION_GROUND up from the screen's bottom. The side margins are also wide enough for the level lines' overhang
 * and the labels left of the house (MARK_LABEL_PX on a screen `widthPx` wide).
 */
export function elevationFrame(box: HouseBox, side: ElevationSide, aspect: number, widthPx: number): ElevationFrame {
  const [left, right] = alongRight(box, side)
  const span = right - left
  // A margin m holds the overhang and the label when m >= MARK_REACH + label * (span + 2m) / widthPx; solved for m.
  // A wider frame (tall houses) only adds margin, and the label's metres grow slower than the margin does.
  const label = MARK_LABEL_PX / widthPx
  const markRoom = (MARK_REACH + label * span) / Math.max(1e-6, 1 - 2 * label)
  const neededWidth = span + 2 * Math.max(span * ELEVATION_MARGIN, markRoom)
  // The house and its margin above it must fit in what is left over the ground line.
  const neededHeight = (box.top * (1 + ELEVATION_MARGIN)) / (1 - ELEVATION_GROUND)
  const width = Math.max(neededWidth, neededHeight * aspect)
  const height = width / aspect
  const centreX = (box.min.x + box.max.x) / 2
  const centreZ = (box.min.z + box.max.z) / 2
  const target = new Vector3(centreX, height / 2 - ELEVATION_GROUND * height, centreZ)
  const from = ELEVATION_FROM[side]
  const position = target.clone().add(new Vector3(from.x, 0, from.z).multiplyScalar(ELEVATION_DISTANCE))
  return { target, position, width }
}

export interface MarkLine {
  from: Vector3
  to: Vector3
}

export interface ElevationMarks {
  /** one per level, ground first: its floor's height across the house, and its label, right-aligned at `labelAt` */
  levels: (MarkLine & { label: string; labelAt: Vector3 })[]
  ground: MarkLine
}

/** "G" for the ground, else the level's floor height to one decimal: "+3.2". */
export const markLabel = (index: number, base: number): string => (index === 0 ? 'G' : `+${base.toFixed(1)}`)

/** Elevation's marks from this side: lines in the plane through the house's middle, facing the camera. */
export function elevationMarks(doc: HouseDoc, box: HouseBox, side: ElevationSide): ElevationMarks {
  const right = elevationRight(side)
  const [left, rightEnd] = alongRight(box, side)
  const middle = (left + rightEnd) / 2
  const centre = { x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2 }
  // A point `along` metres along the screen's right (as alongRight measures), at this height.
  const at = (along: number, y: number) => new Vector3(centre.x + right.x * (along - middle), y, centre.z + right.z * (along - middle))
  return {
    levels: doc.levels.map((level, index) => {
      const base = levelBase(doc, level.id)
      // The label ends at the house's left face, above its line, so it stays inside the frame.
      return { from: at(left - MARK_REACH, base), to: at(rightEnd + MARK_REACH, base), label: markLabel(index, base), labelAt: at(left, base) }
    }),
    ground: { from: at(middle - GROUND_REACH, 0), to: at(middle + GROUND_REACH, 0) },
  }
}
