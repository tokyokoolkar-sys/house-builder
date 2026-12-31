// v57: one mesh for each way a finish is drawn, on what stands in the house and on what waits to be placed, for their shaders to be made
// before the first shows (bar/HandsAhead). A wall, a floor, a column and a piece of furniture have the same one where they have the same
// sort of finish: with a pattern or without, and of metal or not.
import { useState } from 'react'
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Material } from 'three'
import { DEFAULT_FINISH, type FinishFamily } from '../../core/finishes'
import { currentLook } from '../../core/look'
import type { Finish } from '../../core/types'
import { heldFloor, heldWall, trimLook } from '../../scene/group/heldLook'
import { untextured } from '../catalog/catalogRules'
import { copyNodeSlots } from '../catalog/nodeSlots'
import { floorMaterial } from '../floors/materials'
import { surfaceMaterial, type Look } from './materials'
import { patternFor } from './patterns'

const COLOUR = '#cccccc'

/** Read as a drawn pattern is (finishTexture, finishNormalMap). */
function pixel(colour: readonly [number, number, number], space: string): DataTexture {
  const texture = new DataTexture(new Uint8Array([...colour, 255]), 1, 1)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.colorSpace = space
  texture.needsUpdate = true
  return texture
}
const WHITE = pixel([255, 255, 255], SRGBColorSpace)
const FLAT = pixel([128, 128, 255], NoColorSpace)

/** A finish with a pattern of one pixel: to draw a real one takes 20 to 70 ms, and the shader is the same. */
function patterned(...[family, finish, look]: Parameters<typeof surfaceMaterial>): Material {
  const plain = surfaceMaterial(family, finish, { ...look, plain: true })
  const copy = plain.clone()
  copyNodeSlots(plain, copy)
  copy.map = WHITE
  if (currentLook() === 'new') copy.normalMap = FLAT
  return copy
}

function worn(): { stands: Material[]; waits: Material[] } {
  const oak = { kind: 'oak', color: COLOUR } as const
  const glass = { kind: 'glass', color: COLOUR } as const
  const trims = [{ kind: 'wood', color: COLOUR }, { kind: 'metal', color: COLOUR }, { kind: 'painted', color: COLOUR }] as const
  const wall = DEFAULT_FINISH.wall()
  const brick = { kind: 'brick', color: COLOUR } as const
  return {
    stands: [surfaceMaterial('wall', wall), patterned('wall', brick), patterned('roof', { kind: 'metal', color: COLOUR }), ...trims.map((finish) => surfaceMaterial('trim', finish))],
    waits: [floorMaterial(glass), patterned('floor', oak, { opacity: 0.7 }), heldFloor(oak, true), heldWall.seen(wall), patterned('wall', brick, { opacity: 0.7, inDepth: true }), ...trims.map((finish) => trimLook(finish, false))],
  }
}

interface WornProps extends Look {
  family: FinishFamily
  finish: Finish<string>
  /** by what stands in the house; left out, by what waits in the hand */
  stands?: boolean
}

/** v57: one finish, for a part that needs it before all of these are made. In its kind alone: a texture has a warming of its own (catalogWarm). */
export function Worn({ family, finish, stands = false, ...look }: WornProps) {
  const [material] = useState(() => (look.plain || !patternFor(family, finish.kind) ? surfaceMaterial : patterned)(family, untextured(finish), look))
  return (
    <mesh material={material} receiveShadow={stands}>
      <boxGeometry />
    </mesh>
  )
}

/** v57: the same as a thing wears it in the hand, seen through as `waits` says, and as it wears it once it stands. */
export function WornBoth({ waits, ...worn }: Omit<WornProps, 'stands'> & { waits: Look }) {
  return (
    <>
      <Worn {...worn} {...waits} />
      <Worn {...worn} stands />
    </>
  )
}

export function FinishesAhead() {
  const [{ stands, waits }] = useState(worn)
  return [...stands, ...waits].map((material, i) => (
    <mesh key={i} material={material} receiveShadow={i < stands.length}>
      <boxGeometry />
    </mesh>
  ))
}
