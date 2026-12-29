// v57 (SPEC v57 rule 8): a floor that is not there yet, as itself: its own finish and sides, seen through a little, or red. Its place is its
// parent's, the storey's floor at y = 0.
import { useEffect, useMemo } from 'react'
import { FLOOR_Y, SLAB_THICKNESS } from '../../core/constants'
import type { FloorFinish, Vec2, WallFinish } from '../../core/types'
import { heldFloor, heldWall } from '../../scene/group/heldLook'
import { uprightFaceUVs } from '../finishes/uv'
import { floorGeometry, floorKey } from './floorGeometry'
import { holedFloorGeometry } from './ceilingGeometry'
import { platformSideGeometry } from './platformGeometry'

const noRaycast = () => null
/** a hair over the floor it may lie on */
const LIFT = 0.004
const NO_HOLES: readonly Vec2[][] = []

interface HeldFloorProps {
  outline: readonly Vec2[]
  finish: FloorFinish
  /** of a platform; that of a sunken one is under the ground, where nothing is seen */
  height?: number
  /** left out: a finish on a floor that is there, with no sides of its own */
  sideFinish?: WallFinish
  /** over the ground a flat one is a slab */
  upstairs?: boolean
  holes?: readonly Vec2[][]
  invalid: boolean
}

export function HeldFloor({ outline, finish, height = 0, sideFinish, upstairs = false, holes = NO_HOLES, invalid }: HeldFloorProps) {
  const key = `${floorKey(outline)}|${holes.map(floorKey).join('|')}`
  const top = Math.max(FLOOR_Y, height) + LIFT
  const foot = height > 0 ? 0 : -SLAB_THICKNESS
  const sided = sideFinish !== undefined && (height > 0 || (height === 0 && upstairs))
  const { sheet, sides } = useMemo(
    () => ({
      sheet: holes.length > 0 ? holedFloorGeometry(outline, holes as Vec2[][], top) : floorGeometry(outline, top),
      sides: sided ? uprightFaceUVs(platformSideGeometry(outline, top, foot)) : null,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by what the outlines say: a new array of the same corners builds nothing
    [key, top, foot, sided],
  )
  useEffect(
    () => () => {
      sheet.dispose()
      sides?.dispose()
    },
    [sheet, sides],
  )
  return (
    <>
      <mesh name="held-floor" geometry={sheet} material={heldFloor(finish, invalid)} raycast={noRaycast} renderOrder={1} />
      {sides && sideFinish ? <mesh geometry={sides} material={(invalid ? heldWall.refused : heldWall.seen)(sideFinish)} raycast={noRaycast} renderOrder={1} /> : null}
    </>
  )
}
