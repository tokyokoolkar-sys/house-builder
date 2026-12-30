// v57 (SPEC v57 rule 8): the walls, columns, doors, windows, floors, openings in floors, roofs and pieces of a group that waits to be placed, each as itself out of its own data.
// They are built once, where they were when they were copied, and the whole of them is moved and turned: a slide builds nothing. Only the
// pieces of furniture are put down one by one, for each stands on what is under it, and a floor that grows together with the floors it
// lands beside.
import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import type { BufferGeometry, Material } from 'three'
import { placePoint, type Clip, type Placement } from '../../core/group'
import { bottomOf, levelBase, levelIndex, wallTop } from '../../core/levels'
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
import { cornerCuts, openCornerEnds, type CornerCut } from '../../features/openings/corner'
import { ghostLook } from '../../features/openings/ghostParts'
import { METALS } from '../../features/openings/handles'
import { slidesIn } from '../../features/openings/openingLook'
import type { OpeningPart, PartMaterial } from '../../features/openings/openingModel'
import { centreHeight } from '../../features/openings/placement'
import { openingLine } from '../../features/openings/runLine'
import { holesOn } from '../../features/openings/runs'
import { PLANT_MATERIAL } from '../../features/plants/plantGeometry'
import { HeldRoof } from '../../features/roofs/HeldRoof'
import { bendsWithWall, openingPlacement } from '../../features/walls'
import { clearances } from '../../features/walls/clearance'
import { wallBands } from '../../features/walls/joins'
import { skinSide } from '../../features/walls/thickness'
import { raisedTop } from '../../features/walls/toRoof'
import { BandedWallBody } from '../../features/walls/WallBody'
import { heldHouse } from './heldHouse'
import { HELD_ORDER, heldWall, REFUSED_PLANT, trimLook } from './heldLook'
import { HeldStill } from './HeldStill'
import { HeldVoid } from './HeldVoid'

const noRaycast = () => null
const NO_OPENINGS: readonly Opening[] = []

const HERE = [0, 0, 0] as const

function OpeningPiece({ part, material }: { part: OpeningPart | BentPart; material: Material }) {
  const geometry = useMemo((): BufferGeometry => ('positions' in part ? bentGeometry(part) : partGeometry(part)), [part])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh position={'positions' in part ? HERE : partPosition(part)} geometry={geometry} material={material} raycast={noRaycast} />
}

const finishOf = ({ leaf, frame }: Opening, material: PartMaterial): TrimFinish =>
  material === 'leaf' ? leaf : material === 'brass' || material === 'steel' ? { kind: 'metal', color: METALS[material] } : frame

interface HeldOpeningProps {
  opening: Opening
  wall: Wall
  /** the house of the group alone (heldHouse) */
  own: HouseDoc
  base: number
  /** where it goes on round a corner, as half of a corner window */
  corners?: readonly CornerCut[]
}

/** In its own hole, as the house draws it once it stands there (OpeningMeshes). */
function HeldOpening({ opening, wall, own, base, corners }: HeldOpeningProps) {
  const { parts, at, turn } = useMemo(() => {
    const drawn = openingLine(own, opening)
    const bent = bendsWithWall(opening) && drawn && !drawn.straight ? drawn.line : null
    const { thickness, offset } = wall
    const look = ghostLook({ spec: opening, flip: opening.flip, depth: opening.depth, wall: { thickness, offset }, unit: bent ? undefined : opening.unit, corners, cut: true, slides: slidesIn(own, wall, opening) })
    const { center, rotationY } = openingPlacement(wall, opening.offset, opening.width)
    // Bent ones stand where they are in the world, and flat ones about the middle of the hole.
    const pieces: readonly (OpeningPart | BentPart)[] = bent ? bentParts(bent, look.parts, opening.offset) : look.parts
    return { parts: pieces.map((part, i) => ({ material: look.parts[i].material, part })), at: bent ? { x: 0, z: 0 } : center, turn: bent ? 0 : rotationY }
  }, [opening, wall, own, corners])
  return (
    <group position={[at.x, base + centreHeight(opening), at.z]} rotation-y={turn}>
      {parts.map(({ part, material }, i) => (
        <OpeningPiece key={i} part={part} material={trimLook(finishOf(opening, material), false)} />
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
      // Over the floor that waits under it.
      renderOrder={HELD_ORDER}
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
  /** given, it is drawn up some pieces a frame, and this says whether all of it is there: until then the caller shows none of it */
  onWhole?: (whole: boolean) => void
}

/** Walls, openings and columns drawn up in one frame, so that a house of forty rooms holds none of them up. */
const BITE = 40

/** where a storey of the house the group is held over stands */
type At = (levelId: Id) => { base: number; height: number; upstairs: boolean }

function HeldPlate({ floor, outline, at, invalid }: { floor: FloorShape; outline: readonly Vec2[]; at: At; invalid: boolean }) {
  const { base, upstairs } = at(floor.levelId)
  return (
    <group position-y={base}>
      <HeldFloor outline={outline} finish={floor.finish} height={floor.height} sideFinish={floor.sideFinish} upstairs={upstairs} invalid={invalid} />
    </group>
  )
}

export function HeldBodies({ clip, placement, levels, invalid, landed, onWhole }: HeldBodiesProps) {
  const doc = useHouse((s) => s.doc)
  const storeys = doc.levels
  // The storey of that id here, and that of an object of the clip.
  const here = useMemo<At>(
    () => (id) => {
      const index = storeys.findIndex((level) => level.id === id)
      return index < 0 ? { base: 0, height: 3, upstairs: false } : { base: levelBase({ levels: storeys }, id), height: storeys[index].height, upstairs: index > 0 }
    },
    [storeys],
  )
  const at = useMemo<At>(() => (id) => here(levels?.[id] ?? id), [here, levels])
  // Read as it is then: only its storeys say how the group is drawn, so nothing else that changes builds it anew.
  const own = useMemo(() => heldHouse({ ...useHouse.getState().doc, levels: storeys }, clip, levels), [clip, levels, storeys])
  // In their own finishes: HeldStill turns them red.
  const pieces = useMemo(() => {
    const top = own.levels.at(-1)!.id
    const [bands, open, holes, cuts] = [wallBands(own, top), openCornerEnds(own), holesOn(own), cornerCuts(own)]
    const clear = clearances(own, bands)
    return [
      ...Object.values(own.walls).map((wall) => (
        <group key={`wall:${wall.id}`} name="held-wall" position-y={here(wall.levelId).base + bottomOf(wall)}>
          <BandedWallBody
            wall={wall}
            openings={holes.get(wall.id) ?? NO_OPENINGS}
            bands={bands.get(wall.id) ?? []}
            cutHeight={wallTop(own, wall) - bottomOf(wall)}
            materialFor={heldWall.seen}
            raised={wall.toRoof ? raisedTop(own, wall) : null}
            open={open.get(wall.id)}
            clear={clear.get(wall.id)}
            outside={skinSide(own, wall)}
            raycast={noRaycast}
          />
        </group>
      )),
      ...Object.values(own.openings).map((opening) => {
        const wall = own.walls[opening.wallId]
        return wall && <HeldOpening key={`opening:${opening.id}`} opening={opening} wall={wall} own={own} base={here(wall.levelId).base + bottomOf(wall)} corners={cuts.get(opening.id)} />
      }),
      ...clip.columns.map((column) => (
        <mesh key={`column:${column.id}`} name="held-column" position={[column.at.x, at(column.levelId).base + bottomOf(column) + column.height / 2, column.at.z]} material={trimLook(column.finish, false)} raycast={noRaycast}>
          <ColumnGeometry section={column.section} width={column.width} height={column.height} />
        </mesh>
      )),
    ]
  }, [clip, own, at, here])
  const [built, setBuilt] = useState(onWhole ? 0 : Infinity)
  const whole = built === Infinity
  useFrame(({ invalidate }) => {
    if (whole) return
    // The last frame puts them together (HeldStill), when all of them are there.
    setBuilt(built < pieces.length ? built + BITE : Infinity)
    invalidate()
  })
  useLayoutEffect(() => {
    onWhole?.(whole)
  }, [whole, onWhole])
  const still = useMemo(() => (whole ? pieces : pieces.slice(0, built)), [pieces, built, whole])
  const roofs = useMemo(
    () => Object.values(own.roofs).map((roof) => <HeldRoof key={roof.id} roof={roof} top={here(roof.levelId).base + here(roof.levelId).height} house={own} invalid={invalid} />),
    [own, here, invalid],
  )
  const voids = useMemo(
    () =>
      clip.voids.map((shape) => (
        <group key={shape.id} position-y={at(shape.levelId).base}>
          <HeldVoid shape={shape} walls={clip.walls.filter(({ levelId }) => levelId === shape.levelId)} invalid={invalid} />
        </group>
      )),
    [clip, at, invalid],
  )
  const plates = useMemo(() => clip.floors.map((floor) => ({ floor, outline: floorOutline(floor) })), [clip])
  // As placePoint does it: about the centre, then along. A turn there is from +x to +z, which is the other way round here.
  const angle = placement.angle ?? 0
  const foot = placePoint({ x: 0, z: 0 }, placement)
  return (
    <>
      <group position={[foot.x, 0, foot.z]} rotation-y={-angle}>
        <HeldStill invalid={invalid} roofs={roofs} whole={whole}>
          {still}
        </HeldStill>
        {voids}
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
