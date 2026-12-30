// A see-through stand-in for a group at a new place (SPEC v8 Q15, Q16), shared by the gizmo's drag
// and the clipboard's paste: walls as full-height slabs, outlines as thin plates, columns as posts, free
// shapes as their own solids (SPEC v10 Q21), all in the pop colour; v55: stairs and railings as themselves
// (SPEC v55 rule 21, group/HeldParts). v57 (SPEC v57 rule 8): of what waits to be placed the walls, columns, doors, windows, floors,
// openings in them, roofs, pieces and shapes too (group/HeldBodies). Red when it cannot go there. It never takes the pointer.
import { useEffect, useMemo } from 'react'
import { BoxGeometry, DoubleSide, MeshBasicMaterial, type Matrix4 } from 'three'
import { COLOR_INVALID, COLOR_POP } from '../core/constants'
import { wallThickness } from '../core/wallFaces'
import { clipShapes, placedShape, placePoint, type Clip, type Landed, type Placement } from '../core/group'
import { bottomOf, levelBase, levelHeight, levelIndex } from '../core/levels'
import { useHouse } from '../core/store'
import type { Id, Vec2 } from '../core/types'
import { floorOutline } from '../features/floors/floorOutline'
import { freeShapePose, shapeLocalGeometry } from '../features/shapes/geometry'
import { polyline } from '../features/walls/arc'
import { drawnHeight, furnitureLift, furniturePoint } from '../features/furniture/furniturePose'
import { HeldBodies } from './group/HeldBodies'
import { WaitingSolid } from '../features/shapes/WaitingShape'
import { HeldParts } from './group/HeldParts'
import { endLanding, landedFor } from './groupLanding'

const noRaycast = () => null
const PLATE = 0.04
const POST = 0.3
const box = new BoxGeometry(1, 1, 1)
const materials = {
  valid: new MeshBasicMaterial({ color: COLOR_POP, transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide }),
  invalid: new MeshBasicMaterial({ color: COLOR_INVALID, transparent: true, opacity: 0.45, depthWrite: false, side: DoubleSide }),
}

interface Slab {
  from: Vec2
  to: Vec2
  bottom: number
  height: number
  thickness: number
}

interface GroupGhostProps {
  clip: Clip
  placement: Placement
  /** clip level id → level id in this house; missing ones keep their id */
  levels?: Record<Id, Id>
  invalid: boolean
  /** the house with the group in it (insertClip); none where it cannot go */
  landed?: Landed
  /** true for a move or a turn: the group leaves where it stands; else (a paste) it lands beside what is there */
  replaces?: boolean
  /** v57: it waits to be placed, and is drawn as itself; else it is a trace of what one holds, which is still seen where it stands */
  itself?: boolean
  /** see HeldBodies */
  onWhole?: (whole: boolean) => void
}

export function GroupGhost({ clip, placement, levels, invalid, landed: house, replaces = false, itself = false, onWhole }: GroupGhostProps) {
  const doc = useHouse((s) => s.doc)
  const landed = useMemo(() => landedFor(clip, doc, placement, levels, replaces), [doc, clip, placement, levels, replaces])
  useEffect(() => () => endLanding(clip), [clip])
  const slabs = useMemo(() => {
    const where = (id: Id) => {
      const level = levels?.[id] ?? id
      // A level this house lacks draws on the ground; placing it there is refused anyway.
      return levelIndex(doc, level) < 0 ? { base: 0, height: 3 } : { base: levelBase(doc, level), height: levelHeight(doc, level) }
    }
    const at = (p: Vec2) => placePoint(p, placement)
    const out: Slab[] = []
    const edges = (nodes: readonly Vec2[], bottom: number, height: number, place = at) =>
      nodes.forEach((p, i) => out.push({ from: place(p), to: place(nodes[(i + 1) % nodes.length]), bottom, height, thickness: 0.08 }))
    for (const wall of itself ? [] : clip.walls) {
      const { base, height } = where(wall.levelId)
      const top = clip.wallTops[wall.id] ?? height
      // v13: a wall on a platform runs from its bottom to its top.
      const bottom = Math.min(bottomOf(wall), top)
      const points = polyline(wall)
      for (let i = 0; i + 1 < points.length; i++) out.push({ from: at(points[i]), to: at(points[i + 1]), bottom: base + bottom, height: top - bottom, thickness: wallThickness(wall) })
    }
    for (const f of itself ? [] : clip.floors) {
      const placed = landed.get(f.id)
      edges(placed ?? floorOutline(f), where(f.levelId).base, Math.max(PLATE, f.height), placed ? (p) => p : at)
    }
    for (const v of itself ? [] : clip.voids) edges(floorOutline(v), where(v.levelId).base, PLATE)
    for (const r of itself ? [] : clip.roofs) {
      const { base, height } = where(r.levelId)
      edges(r.nodes, base + height, PLATE * 2)
    }
    const post = (p: Vec2, bottom: number, height: number) => {
      const c = at(p)
      out.push({ from: { x: c.x - POST / 2, z: c.z }, to: { x: c.x + POST / 2, z: c.z }, bottom, height, thickness: POST })
    }
    for (const c of itself ? [] : clip.columns) post(c.at, where(c.levelId).base + bottomOf(c), c.height)
    // v18: a piece as its body, across its width and as deep as it is (placePoint is applied by `at`).
    for (const f of itself ? [] : (clip.furniture ?? [])) {
      const from = furniturePoint(f, { x: -f.width / 2, z: 0 })
      const to = furniturePoint(f, { x: f.width / 2, z: 0 })
      // It stands on the platform under its centre where it lands, plus its base.
      const landed = { ...f, levelId: levels?.[f.levelId] ?? f.levelId, at: at(f.at) }
      out.push({ from: at(from), to: at(to), bottom: where(f.levelId).base + furnitureLift(doc, landed), height: drawnHeight(doc, landed), thickness: f.depth })
    }
    return out
  }, [clip, placement, levels, doc, landed, itself])

  // A shape's own solid, built again only when a mirror would flip a prism's outline.
  const mirror = placement.mirror
  const solids = useMemo(() => clipShapes(clip).map((shape) => shapeLocalGeometry(placedShape(shape, { centre: { x: 0, z: 0 }, mirror }))), [clip, mirror])
  useEffect(() => () => solids.forEach((solid) => solid.dispose()), [solids])
  const poses = useMemo(
    () =>
      clipShapes(clip).map((shape): Matrix4 => {
        const level = levels?.[shape.levelId] ?? shape.levelId
        return freeShapePose(placedShape(shape, placement), levelIndex(doc, level) < 0 ? 0 : levelBase(doc, level))
      }),
    [clip, placement, levels, doc],
  )

  return (
    <group>
      <HeldParts clip={clip} placement={placement} levels={levels} invalid={invalid} landed={house} />
      {itself ? <HeldBodies clip={clip} placement={placement} levels={levels} invalid={invalid} landed={landed} onWhole={onWhole} /> : null}
      {slabs.map(({ from, to, bottom, height, thickness }, i) => {
        const length = Math.hypot(to.x - from.x, to.z - from.z)
        return (
          <mesh
            key={i}
            geometry={box}
            material={invalid ? materials.invalid : materials.valid}
            position={[(from.x + to.x) / 2, bottom + height / 2, (from.z + to.z) / 2]}
            rotation-y={-Math.atan2(to.z - from.z, to.x - from.x)}
            scale={[Math.max(length, 0.001), height, thickness]}
            raycast={noRaycast}
            renderOrder={5}
          />
        )
      })}
      {solids.map((solid, i) => (
        <group key={`shape:${i}`} matrix={poses[i]} matrixAutoUpdate={false}>
          {itself ? (
            <WaitingSolid shape={clipShapes(clip)[i]} solid={solid} invalid={invalid} />
          ) : (
            <mesh geometry={solid} material={invalid ? materials.invalid : materials.valid} raycast={noRaycast} renderOrder={5} />
          )}
        </group>
      ))}
    </group>
  )
}
