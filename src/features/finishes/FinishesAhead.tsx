// v57: one mesh for each way a finish is drawn, on what stands in the house and on what waits to be placed, for their shaders to be made
// before the first shows (bar/HandsAhead). A wall, a floor, a column and a piece of furniture have the same one where they have the same
// sort of finish: with a pattern or without, and of metal or not.
import { use, useState } from 'react'
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Material } from 'three'
import { DEFAULT_FINISH, type FinishFamily } from '../../core/finishes'
import { currentLook } from '../../core/look'
import type { Finish } from '../../core/types'
import { heldFloor, heldWall, trimLook } from '../../scene/group/heldLook'
import { loadCatalog } from '../catalog/catalogList'
import { untextured } from '../catalog/catalogRules'
import { copyNodeSlots } from '../catalog/nodeSlots'
import { floorMaterial } from '../floors/materials'
import { catalogShapeCopy, surfaceMaterial, type Look } from './materials'
import { patternFor } from './patterns'
import { standsForPattern } from './patternsAhead'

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
  /** by many of one shape, drawn as one */
  copies?: boolean
  /** its real pattern is drawn too, while the part is held (HandsAhead) */
  withPattern?: boolean
}

const Wearer = ({ material, stands, copies }: Pick<WornProps, 'stands' | 'copies'> & { material: Material }) =>
  copies ? (
    <instancedMesh args={[undefined, undefined, 1]} material={material} receiveShadow={stands}>
      <boxGeometry />
    </instancedMesh>
  ) : (
    <mesh material={material} receiveShadow={stands}>
      <boxGeometry />
    </mesh>
  )

/** one for the page, which never fails: without the list a texture draws its kind */
let listed: Promise<unknown> | null = null

/**
 * v57: the same finish with its texture from the catalog. The house draws a texture only once something in it has that (paintCatalog), so
 * with Bounced light off its shader was made at the click, which held the picture for a quarter of a second. The list says how it is tiled.
 */
export function Textured({ family, finish, stands = false, copies = false, ...look }: WornProps) {
  use((listed ??= loadCatalog().catch(() => undefined)))
  // Its kind's pattern is not to be drawn for it: what is copied has the texture in that place.
  const [material] = useState(() => {
    const own = surfaceMaterial(family, finish, { ...look, plain: true })
    return catalogShapeCopy(own) ?? own
  })
  return <Wearer material={material} stands={stands} copies={copies} />
}

/** v57: one finish, for a part that needs it before all of these are made, and with its texture where it has one and New draws it. */
export function Worn({ family, finish, stands = false, copies = false, withPattern = false, ...look }: WornProps) {
  const [material] = useState(() => {
    if (look.plain || !patternFor(family, finish.kind)) return surfaceMaterial(family, untextured(finish), look)
    const own = patterned(family, untextured(finish), look)
    if (withPattern) standsForPattern(own, { family, kind: finish.kind, unit: look.unit ?? 1 })
    return own
  })
  const shows = finish.texture !== undefined && look.tint === undefined && currentLook() === 'new'
  return (
    <>
      <Wearer material={material} stands={stands} copies={copies} />
      {shows ? <Textured family={family} finish={finish} stands={stands} copies={copies} {...look} /> : null}
    </>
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
