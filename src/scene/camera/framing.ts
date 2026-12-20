// The sums behind Plan and Elevation's cameras (SPEC v14 rules 7 and 8): how wide Plan starts, what the whole house
// takes up, how Elevation frames it from each side, and where its level marks go.
import { Box3, Vector3 } from 'three'
import { LOT_DEFAULT } from '../../core/constants'
import { lotSpan } from '../../core/lot'
import { extentSpan, hasContext, type HasExtent } from '../viewExtent'
import { bottomOf, hasLevelAbove, levelBase, levelTop, stairRise, wallTop } from '../../core/levels'
import { stairFootprint } from '../../core/stairs'
import type { HouseDoc, Vec2 } from '../../core/types'
import { houseView } from '../../core/view'
import type { ElevationSide } from '../../core/ui'
import { floorOutline } from '../../features/floors/floorOutline'
import { dormerFootprints } from '../../features/roofs/dormers'
import { raisedRuns } from '../../features/roofs/raised'
import { flatCornersOf, flatSupportsOf, roofFacesOf } from '../../features/roofs/roofEdges'
import { roofGeometry } from '../../features/roofs/roofGeometry'
import { drawnRoof } from '../../features/roofs/smoothPoints'
import { shapeCorners } from '../../features/shapes/geometry'
import { polyline } from '../../features/walls/arc'
import { furnitureCorners, furnitureFoot } from '../../features/furniture/furniturePose'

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
/** a label's height above its line, in pixels */
export const MARK_LABEL_HEIGHT_PX = 18
/** the ground line runs this far each way, past any frame the zoom allows */
const GROUND_REACH = 400

/** The metres across an orbit camera sees at its orbit centre: the visible width at that distance. */
export function orbitWidth(distance: number, fovDeg: number, aspect: number): number {
  return 2 * distance * Math.tan((fovDeg * Math.PI) / 360) * aspect
}

/** v19: the most Plan shows across for this lot alone: PLAN_MAX_WIDTH on the 24 m lot or smaller, growing with a larger one. */
export const lotPlanMaxWidth = (doc: HasExtent): number => PLAN_MAX_WIDTH * Math.max(1, lotSpan(doc) / LOT_DEFAULT)
/** v23 (SPEC v23 S3): in a street Plan's widest view holds the extent and this share round it, both ways (today's sum would give 600 m). */
export const STREET_PLAN_SHARE = 1.2

/**
 * The most Plan shows across on a pane this wide for its height (`aspect`). Without a street, the lot's own width,
 * whatever the pane's shape. In a street, wide enough that the extent and its share fit up the screen as well as
 * across it (a landscape pane would otherwise cut the top and bottom rows), and never narrower than without a street.
 */
export const planMaxWidth = (doc: HasExtent, aspect: number): number =>
  hasContext(doc) ? Math.max(lotPlanMaxWidth(doc), STREET_PLAN_SHARE * extentSpan(doc) * Math.max(1, aspect)) : lotPlanMaxWidth(doc)

/** Plan's zoom (pixels per metre) for this width across, held between PLAN_MIN_WIDTH and planMaxWidth. */
export function planZoom(widthPx: number, heightPx: number, metres: number, doc: HasExtent): number {
  const [min, max] = planZoomLimits(widthPx, heightPx, doc)
  return Math.min(max, Math.max(min, widthPx / metres))
}

/** The zoom range that keeps Plan between PLAN_MIN_WIDTH and planMaxWidth across, on a pane widthPx by heightPx. */
export const planZoomLimits = (widthPx: number, heightPx: number, doc: HasExtent): [min: number, max: number] => [
  widthPx / planMaxWidth(doc, widthPx / heightPx),
  widthPx / PLAN_MIN_WIDTH,
]

/** The whole house as a box: every level's walls, roofs, floors, columns, stairs and shapes, from the ground up. */
export interface HouseBox {
  min: Vec2
  max: Vec2
  /** the highest thing drawn, or the highest level's floor (its line and label show even with nothing on it) */
  top: number
  /** the highest level line, which carries a label above it; left out, no level above the ground */
  lineTop?: number
}

/** Below this share of the screen left over beside (or over) the labels, the frame keeps its plain margin instead. */
const LABEL_ROOM_MIN = 0.2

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
    points.push(...floorOutline(floor))
    top = Math.max(top, levelBase(doc, floor.levelId) + floor.height)
  }
  for (const column of Object.values(doc.columns)) {
    const half = column.width / 2
    points.push({ x: column.at.x - half, z: column.at.z - half }, { x: column.at.x + half, z: column.at.z + half })
    top = Math.max(top, levelBase(doc, column.levelId) + bottomOf(column) + column.height)
  }
  // v15: a railing's top is its level's floor, its base and its height.
  for (const railing of Object.values(doc.railings)) {
    points.push(...railing.nodes)
    top = Math.max(top, levelBase(doc, railing.levelId) + (railing.base ?? 0) + railing.height)
  }
  // v18: a piece's body, from its foot to its top.
  for (const piece of Object.values(doc.furniture)) {
    points.push(...furnitureCorners(piece))
    top = Math.max(top, furnitureFoot(doc, piece) + piece.height)
  }
  for (const stair of Object.values(doc.stairs)) {
    const rise = stairRise(doc, stair)
    points.push(...stairFootprint(stair, rise))
    top = Math.max(top, levelBase(doc, stair.levelId) + bottomOf(stair) + rise)
  }
  // Free shapes, solid or cut: both are drawn (a cut as its ghost). The box round each where it stands.
  for (const shape of Object.values(doc.shapes)) {
    for (const corner of shapeCorners(doc, shape)) {
      points.push({ x: corner.x, z: corner.z })
      top = Math.max(top, corner.y)
    }
  }
  // A roof reaches past its outline (overhangs) and above its level (the ridge): its drawn geometry says how far.
  for (const roof of Object.values(doc.roofs)) {
    // Built from exactly what RoofMeshes draws it with: a flat roof's supports and its sharp corners' covers (R3
    // corners, which reach past the plain bevel), a pitched one's wall faces (SPEC R2 rule P1), raised ends, dormer holes.
    // v46: a flat roof's curves through its Smooth points worked out, as RoofMeshes draws it.
    const drawn = drawnRoof(roof)
    const faces = roofFacesOf(doc, drawn)
    const geometry = roofGeometry(
      drawn,
      levelTop(doc, roof.levelId),
      hasLevelAbove(doc, roof.levelId),
      flatSupportsOf(doc, drawn),
      raisedRuns(doc, drawn),
      dormerFootprints(drawn, faces),
      faces,
      flatCornersOf(doc, drawn),
    )
    geometry.computeBoundingBox()
    const box = geometry.boundingBox ?? new Box3()
    geometry.dispose()
    if (box.isEmpty()) continue
    points.push({ x: box.min.x, z: box.min.z }, { x: box.max.x, z: box.max.z })
    top = Math.max(top, box.max.y)
  }
  // Every level's floor line shows, an empty level's too.
  const lineTop = Math.max(...doc.levels.map((level) => levelBase(doc, level.id)))
  const lines = lineTop > 0 ? { lineTop } : {}
  if (points.length === 0) return { min: { x: -4, z: -4 }, max: { x: 4, z: 4 }, top: Math.max(3, lineTop), ...lines }
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  return { min: { x: Math.min(...xs), z: Math.min(...zs) }, max: { x: Math.max(...xs), z: Math.max(...zs) }, top: Math.max(top, 1, lineTop), ...lines }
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
  // On a screen too narrow for that, the plain margin: the labels may then be cut, but the house still fits.
  const label = MARK_LABEL_PX / widthPx
  const spare = 1 - 2 * label
  const markRoom = spare > LABEL_ROOM_MIN ? (MARK_REACH + label * span) / spare : 0
  const neededWidth = span + 2 * Math.max(span * ELEVATION_MARGIN, markRoom)
  // The house and its margin above it must fit in what is left over the ground line.
  let neededHeight = (box.top * (1 + ELEVATION_MARGIN)) / (1 - ELEVATION_GROUND)
  // And the highest level's label over its line: lineTop + labelHeight * H <= (1 - ground) * H, solved for H.
  const labelHeight = MARK_LABEL_HEIGHT_PX / (widthPx / aspect)
  const over = 1 - ELEVATION_GROUND - labelHeight
  if (box.lineTop !== undefined && over > LABEL_ROOM_MIN) neededHeight = Math.max(neededHeight, box.lineTop / over)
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
