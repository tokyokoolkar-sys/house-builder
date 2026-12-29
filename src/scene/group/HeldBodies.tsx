// v57 (SPEC v57 rule 8): the walls, columns, doors, windows, floors, openings in floors, roofs and pieces of a group that waits to be placed, each as itself out of its own data.
// They are built once, where they were when they were copied, and the whole of them is moved and turned: a slide builds nothing. Only the
// pieces of furniture are put down one by one, for each stands on what is under it, and a floor that grows together with the floors it
// lands beside.
import { useEffect, useMemo } from 'react'
import type { BufferGeometry, Material, MeshStandardMaterial } from 'three'
import { placePoint, type Clip, type Placement } from '../../core/group'
import { bottomOf, levelBase, levelHeight, levelIndex } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FloorShape, Furniture, HouseDoc, Id, Opening, TrimFinish, Vec2, Wall } from '../../core/types'
import { ColumnGeometry } from '../../features/columns/ColumnMeshes'
import { floorOutline } from '../../features/floors/floorOutline'
import { HeldFloor } from '../../features/floors/HeldFloor'
import { furnitureGeometry } from '../../features/furniture/furnitureGeometry'
import { defaultFurnitureFinish } from '../../features/furniture/furnitureKinds'
import { drawnHeight, furnitureLift, furnitureYaw } from '../../features/furniture/furniturePose'
import { isPlant } from '../../features/furniture/plants'
import { bentGeometry, partGeometry, partPosition } from '../../features/openings/bentGeometry'
import { bentParts, type BentPart } from '../../features/openings/bentOpening'
import { ghostLook } from '../../features/openings/ghostParts'
import { METALS } from '../../features/openings/handles'
import { slidesIn } from '../../features/openings/openingLook'
import type { OpeningPart, PartMaterial } from '../../features/openings/openingModel'
import { centreHeight } from '../../features/openings/placement'
import { openingLine } from '../../features/openings/runLine'
import { PLANT_MATERIAL } from '../../features/plants/plantGeometry'
import { HeldRoof } from '../../features/roofs/HeldRoof'
import { openingPlacement } from '../../features/walls'
import { WallBody } from '../../features/walls/WallBody'
import { wallEnds } from '../../features/walls/wallShape'
import { heldWall, REFUSED_PLANT, trimLook } from './heldLook'
import { HeldVoid } from './HeldVoid'

const noRaycast = () => null
const NO_OPENINGS: readonly Opening[] = []

const HERE = [0, 0, 0] as const

function OpeningPiece({ part, material }: { part: OpeningPart | BentPart; material: MeshStandardMaterial }) {
  const geometry = useMemo((): BufferGeometry => ('positions' in part ? bentGeometry(part) : partGeometry(part)), [part])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh position={'positions' in part ? HERE : partPosition(part)} geometry={geometry} material={material} raycast={noRaycast} />
}

const finishOf = ({ leaf, frame }: Opening, material: PartMaterial): TrimFinish =>
  material === 'leaf' ? leaf : material === 'brass' || material === 'steel' ? { kind: 'metal', color: METALS[material] } : frame

/** In its own hole, on the wall as it was copied: `own` is a house of the group alone. */
function HeldOpening({ opening, wall, own, base, invalid }: { opening: Opening; wall: Wall; own: HouseDoc; base: number; invalid: boolean }) {
  const { parts, at, turn } = useMemo(() => {
    const drawn = openingLine(own, opening)
    const bent = drawn && !drawn.straight ? drawn.line : null
    const { thickness, offset } = wall
    const look = ghostLook({ spec: opening, flip: opening.flip, depth: opening.depth, wall: { thickness, offset }, unit: bent ? undefined : opening.unit, cut: true, slides: slidesIn(own, wall, opening) })
    const { center, rotationY } = openingPlacement(wall, opening.offset, opening.width)
    // Bent ones stand where they are in the world, and flat ones about the middle of the hole.
    const pieces: readonly (OpeningPart | BentPart)[] = bent ? bentParts(bent, look.parts, opening.offset) : look.parts
    return { parts: pieces.map((part, i) => ({ material: look.parts[i].material, part })), at: bent ? { x: 0, z: 0 } : center, turn: bent ? 0 : rotationY }
  }, [opening, wall, own])
  return (
    <group position={[at.x, base + centreHeight(opening), at.z]} rotation-y={turn}>
      {parts.map(({ part, material }, i) => (
        <OpeningPiece key={i} part={part} material={trimLook(finishOf(opening, material), invalid)} />
      ))}
    </group>
  )
}

function HeldPiece({ piece, placement, house, invalid }: { piece: Furniture; placement: Placement; house: HouseDoc; invalid: boolean }) {
  const landed = { ...piece, at: placePoint(piece.at, placement) }
  const plant = isPlant(piece.kind)
  const material: Material = !plant ? trimLook(piece.finish ?? defaultFurnitureFinish(piece.kind), invalid) : invalid ? REFUSED_PLANT : PLANT_MATERIAL
  return (
    <mesh
      position={[landed.at.x, levelBase(house, piece.levelId) + furnitureLift(house, landed), landed.at.z]}
      rotation-y={furnitureYaw(piece) - (placement.angle ?? 0)}
      scale-x={piece.mirrored ? -1 : 1}
      geometry={furnitureGeometry({ ...piece, height: drawnHeight(house, piece) })}
      material={material}
      raycast={noRaycast}
    />
  )
}

interface HeldBodiesProps {
  clip: Clip
  placement: Placement
  /** clip level id → level id in this house; missing ones keep their id */
  levels?: Record<Id, Id>
  invalid: boolean
  /** the floors that take another shape where they land (groupLanding), as they are there */
  landed: ReadonlyMap<Id, readonly Vec2[]>
}

type At = (levelId: Id) => { base: number; height: number; upstairs: boolean }

function HeldPlate({ floor, outline, at, invalid }: { floor: FloorShape; outline: readonly Vec2[]; at: At; invalid: boolean }) {
  const { base, upstairs } = at(floor.levelId)
  return (
    <group position-y={base}>
      <HeldFloor outline={outline} finish={floor.finish} height={floor.height} sideFinish={floor.sideFinish} upstairs={upstairs} invalid={invalid} />
    </group>
  )
}

export function HeldBodies({ clip, placement, levels, invalid, landed }: HeldBodiesProps) {
  const doc = useHouse((s) => s.doc)
  const at = useMemo<At>(
    () => (id) => {
      const level = levels?.[id] ?? id
      return levelIndex(doc, level) < 0 ? { base: 0, height: 3, upstairs: false } : { base: levelBase(doc, level), height: levelHeight(doc, level), upstairs: levelIndex(doc, level) > 0 }
    },
    [doc, levels],
  )
  const still = useMemo(() => {
    const own: HouseDoc = { ...doc, levels: clip.levels, walls: Object.fromEntries(clip.walls.map((wall) => [wall.id, wall])), openings: Object.fromEntries(clip.openings.map((one) => [one.id, one])) }
    const wallsOf = (id: Id) => clip.walls.filter(({ levelId }) => levelId === id)
    const ends = new Map(clip.levels.flatMap(({ id }) => [...wallEnds(wallsOf(id))]))
    return (
      <>
        {clip.walls.map((wall) => {
          const { base, height } = at(wall.levelId)
          const top = clip.wallTops[wall.id] ?? height
          const bottom = Math.min(bottomOf(wall), top)
          const openings = clip.openings.filter(({ wallId }) => wallId === wall.id)
          return (
            <group key={wall.id} name="held-wall">
              <group position-y={base + bottom}>
                <WallBody wall={wall} openings={openings.length > 0 ? openings : NO_OPENINGS} cutHeight={top - bottom} ends={ends.get(wall.id)!} materialFor={invalid ? heldWall.refused : heldWall.seen} outside="left" raycast={noRaycast} />
              </group>
              {openings.map((opening) => (
                <HeldOpening key={opening.id} opening={opening} wall={wall} own={own} base={base + bottom} invalid={invalid} />
              ))}
            </group>
          )
        })}
        {clip.columns.map((column) => (
          <mesh key={column.id} name="held-column" position={[column.at.x, at(column.levelId).base + bottomOf(column) + column.height / 2, column.at.z]} material={trimLook(column.finish, invalid)} raycast={noRaycast}>
            <ColumnGeometry section={column.section} width={column.width} height={column.height} />
          </mesh>
        ))}
        {clip.roofs.map((roof) => (
          <HeldRoof key={roof.id} roof={roof} top={at(roof.levelId).base + at(roof.levelId).height} house={own} invalid={invalid} />
        ))}
        {clip.voids.map((shape) => (
          <group key={shape.id} position-y={at(shape.levelId).base}>
            <HeldVoid shape={shape} walls={wallsOf(shape.levelId)} invalid={invalid} />
          </group>
        ))}
      </>
    )
  }, [clip, doc, at, invalid])
  const plates = useMemo(() => clip.floors.map((floor) => ({ floor, outline: floorOutline(floor) })), [clip])
  // As placePoint does it: about the centre, then along. A turn there is from +x to +z, which is the other way round here.
  const angle = placement.angle ?? 0
  const foot = placePoint({ x: 0, z: 0 }, placement)
  return (
    <>
      <group position={[foot.x, 0, foot.z]} rotation-y={-angle}>
        {still}
        {plates.map(({ floor, outline }) => (landed.has(floor.id) ? null : <HeldPlate key={floor.id} floor={floor} outline={outline} at={at} invalid={invalid} />))}
      </group>
      {plates.map(({ floor }) => {
        const outline = landed.get(floor.id)
        return outline && <HeldPlate key={floor.id} floor={floor} outline={outline} at={at} invalid={invalid} />
      })}
      {(clip.furniture ?? []).map((piece) => {
        const levelId = levels?.[piece.levelId] ?? piece.levelId
        return levelIndex(doc, levelId) < 0 ? null : <HeldPiece key={piece.id} piece={{ ...piece, levelId }} placement={placement} house={doc} invalid={invalid} />
      })}
    </>
  )
}
