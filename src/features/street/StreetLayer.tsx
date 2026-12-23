// v23 (SPEC v23 S1, S2), v45 (SPEC v45 phase C): the street round the lot, drawn from the site's context and the lot.
// It is scenery: never picked, never snapped to, not in the doc, and left out of the New sun's shadow fit. Without a
// context it draws nothing, so a house standing alone looks exactly as before.
import type { ThreeElements } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Color, CustomBlending, DstColorFactor, DoubleSide, FrontSide, MeshStandardMaterial, OneFactor } from 'three'
import { useClay } from '../../core/clay'
import { useSkyNow } from '../../core/sunSettings'
import { LOT_DEFAULT } from '../../core/constants'
import { effectiveLook, useLook } from '../../core/look'
import { lotOf } from '../../core/lot'
import type { Lot, StreetContext, StreetSide } from '../../core/types'
import { useUI } from '../../core/ui'
import { useView } from '../../core/view'
import { ADDED, MARKED, NO_MARK } from '../../scene/atmosphere/glow'
import { UNTRACED } from '../../scene/gi/giSource'
import { lampShare, moonShare, TO_MOON } from '../../scene/sky/nightLight'
import { SUN_GONE } from '../../scene/sky/sunLight'
import { BANDS } from '../../scene/groundBands'
import { speckleTexture } from '../../scene/textures'
import { groundPieces, holedGeometry, type Pit, pitsOf } from '../floors/groundPits'
import { PLANT_MATERIAL } from '../plants/plantGeometry'
import { type Street as StreetModel, streetContext } from '../site/street'
import { houseGeometry, type PlacedHouse } from './houses/houseGeometry'
import { flatShadowGeometry, flatShadows, MOON_DARKNESS, shadowOpacity } from './groundShadows'
import { bandGeometry, groundAround, KERB_HEIGHT, streetSurfaces, type Surfaces } from './streetGeometry'
import { lampHeads, lampLight, litGround, litWindows } from './streetNight'
import { gardenPlants } from './gardenPlants'
import { streetParts } from './streetParts'
import { requestStreetTextures, STREET_MAPS, streetMapColour, useStreetTextures, type StreetMapKind } from './streetTextures'
import { catalogNodes, HEX_MARK, initNodeSlots } from '../catalog/nodeSlots'
import { HEX_TURN, hexBeforeCompile, variedBeforeCompile } from '../textures/hexGL'
import { rendererChoice } from '../../scene/renderer'

const noRaycast = () => null
/** Classic's flat colours (v23's), and the New look's: the colours the user picked the maps at (SPEC v45 C5) */
const CLASSIC = { carriage: '#5f5f5c', sidewalk: '#cfc8bb', kerb: '#d6d2c8', driveway: '#cfc8bb' } as const
const NEW = { carriage: '#86827e', sidewalk: '#c3c0b8' } as const
const LIFTED = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 } as const

/** The ground round the lot: the Diorama's bands, one mesh each, its speckles at the lot's scale; the top band holds the grass. */
function Ground({ lot, extent, surfaces }: { lot: Lot; extent: StreetModel['extent']; surfaces: Surfaces }) {
  const maps = useMemo(
    () =>
      BANDS.map((band, i) =>
        speckleTexture({ base: band.base, flecks: band.flecks, count: band.count, fleckSize: i === 0 ? 2.4 : 7, repeat: [1, 1], seed: 11 + i }),
      ),
    [],
  )
  useEffect(() => () => maps.forEach((map) => map.dispose()), [maps])
  const geometries = useMemo(() => {
    const pieces = groundAround(lot, extent)
    return BANDS.map((band, i) => {
      const [u, v] = band.repeat
      const top = -BANDS.slice(0, i).reduce((sum, above) => sum + above.thickness, 0)
      const perMetre: [number, number] = [u / LOT_DEFAULT, v / LOT_DEFAULT]
      // As the Diorama's: the grass repeats per metre both ways, the soil once (v) up its thickness. The top band starts
      // under the carriageway, the grass and the skirts closing it (SPEC v45 C4).
      if (i === 0) return bandGeometry(pieces, top, top - band.thickness, perMetre, (v * lot.d) / LOT_DEFAULT, { boxTop: -KERB_HEIGHT, grass: surfaces.grass, skirts: surfaces.skirts })
      return bandGeometry(pieces, top, top - band.thickness, perMetre, v)
    })
  }, [lot, extent, surfaces])
  useEffect(() => () => geometries.forEach((geometry) => geometry.dispose()), [geometries])
  return (
    <>
      {geometries.map((geometry, i) => (
        <mesh key={BANDS[i].base} geometry={geometry} receiveShadow raycast={noRaycast}>
          <meshStandardMaterial map={maps[i]} roughness={0.95} />
        </mesh>
      ))}
    </>
  )
}

/**
 * v47 (SPEC v47 rules 7, 15): a photo-mapped street material hex-tiled (the asphalt and the plain concrete, each tile
 * turning, with the street's switch on) or plain (the sidewalk's scored joints always, the rest with it off), both with
 * the slow variation; its uvs are in metres. WebGL: the hook, whose maps all read the street's 1 / tile transform.
 * WebGPU: the colour (and hex-tiled normal) nodes, its slots first in their order (as a finish's), so Bounced light's
 * compile-ahead copy keys as it does (nodeSlots.ts).
 */
function tiled(material: MeshStandardMaterial, hex: StreetMapKind | null): MeshStandardMaterial {
  material.userData[HEX_TURN] = 1
  if (rendererChoice() !== 'webgpu') {
    material.onBeforeCompile = hex ? hexBeforeCompile : variedBeforeCompile
    return material
  }
  const nodes = catalogNodes()
  if (!nodes || !material.map || !material.normalMap) return material
  initNodeSlots(material)
  if (hex) Object.assign(material, nodes.streetHex(material.map, material.normalMap, STREET_MAPS[hex].tile), { [HEX_MARK]: 1 })
  else Object.assign(material, { colorNode: nodes.streetVaried })
  return material
}

/**
 * The materials of the carriageway, the sidewalks, the kerb and the driveways: textured in the New look once the maps
 * are in; v47: the asphalt and the plain concrete hex-tiled while the street's switch is on.
 */
function useSurfaceMaterials(isNew: boolean, hex: boolean) {
  const status = useStreetTextures((s) => s.status)
  const maps = useStreetTextures((s) => s.maps)
  useEffect(() => {
    if (isNew) requestStreetTextures()
  }, [isNew])
  const photo = isNew && status === 'ready' ? maps : null
  const materials = useMemo(() => {
    if (photo) {
      // the kerb's and the driveways' plain concrete is a vertex colour over one neutral concrete map; only the
      // driveways are pulled forward (one lies DRIVE_LIFT over the grass and must never flicker through it)
      const concrete = (lifted: boolean) => {
        const material = new MeshStandardMaterial({ vertexColors: true, map: photo.concrete.map, normalMap: photo.concrete.normal, roughness: 0.9, ...(lifted ? LIFTED : {}) })
        material.color.copy(streetMapColour('concrete', '#ffffff'))
        return tiled(material, hex ? 'concrete' : null)
      }
      const carriage = new MeshStandardMaterial({ map: photo.asphalt.map, normalMap: photo.asphalt.normal, color: streetMapColour('asphalt', NEW.carriage), roughness: 0.95 })
      return {
        carriage: tiled(carriage, hex ? 'asphalt' : null),
        sidewalk: tiled(new MeshStandardMaterial({ map: photo.sidewalk.map, normalMap: photo.sidewalk.normal, color: streetMapColour('sidewalk', NEW.sidewalk), roughness: 0.92 }), null),
        kerb: concrete(false),
        driveway: concrete(true),
      }
    }
    if (isNew) {
      return {
        carriage: new MeshStandardMaterial({ color: NEW.carriage, roughness: 0.95 }),
        sidewalk: new MeshStandardMaterial({ color: NEW.sidewalk, roughness: 0.92 }),
        kerb: new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
        driveway: new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...LIFTED }),
      }
    }
    return {
      carriage: new MeshStandardMaterial({ color: CLASSIC.carriage, roughness: 0.95 }),
      sidewalk: new MeshStandardMaterial({ color: CLASSIC.sidewalk, roughness: 0.9 }),
      kerb: new MeshStandardMaterial({ color: CLASSIC.kerb, roughness: 0.9 }),
      driveway: new MeshStandardMaterial({ color: CLASSIC.driveway, roughness: 0.9, ...LIFTED }),
    }
  }, [photo, isNew, hex])
  useEffect(() => () => new Set(Object.values(materials)).forEach((m) => m.dispose()), [materials])
  return materials
}

/** v45 (SPEC v45 D2): the one colour Clay draws the houses, their boundaries and the poles in (v23's neighbours') */
export const CLAY = '#d9cfc0'

const housesOf = (street: StreetModel): PlacedHouse[] => street.lots.flatMap((lot) => (lot.house ? [{ parts: lot.house.parts, x: lot.roomX, z: lot.roomZ, facing: lot.facing }] : []))

/**
 * v45 (SPEC v45 H6, H7, C7, C8, D2): the neighbour houses, the boundaries and the light poles in three meshes: the
 * massing (traced by Bounced light), the detail (boundaries and poles included) and the glass (neither traced); the
 * garden trees one by one, not traced (v52: each is grown, and one behind the camera is not drawn). With Clay on, the massing and the detail wear one clay colour. In the New look
 * the massing and the detail cast no real shadow (`cast` off): their flat ground shadows stand for it (SPEC v45 E1).
 */
function Neighbours({ street, cast }: { street: StreetModel; cast: boolean }) {
  const clay = useClay() === 'on'
  const geometry = useMemo(
    () =>
      houseGeometry([
        ...housesOf(street),
        { parts: streetParts(street), x: 0, z: 0, facing: 0 as const },
      ]),
    [street],
  )
  useEffect(() => () => Object.values(geometry).forEach((g) => g.dispose()), [geometry])
  const trees = useMemo(() => gardenPlants(street), [street])
  useEffect(() => () => trees.forEach((tree) => tree.geometry.dispose()), [trees])
  return (
    <>
      <mesh geometry={geometry.massing} castShadow={cast} receiveShadow raycast={noRaycast}>
        {clay ? <meshStandardMaterial key="clay" color={CLAY} roughness={0.9} /> : <meshStandardMaterial key="colour" vertexColors roughness={0.88} />}
      </mesh>
      <mesh geometry={geometry.detail} castShadow={cast} receiveShadow raycast={noRaycast} userData={{ [UNTRACED]: true }}>
        {clay ? <meshStandardMaterial key="clay" color={CLAY} roughness={0.9} /> : <meshStandardMaterial key="colour" vertexColors roughness={0.8} />}
      </mesh>
      <mesh geometry={geometry.glass} receiveShadow raycast={noRaycast} userData={{ [UNTRACED]: true }}>
        <meshStandardMaterial vertexColors roughness={0.2} metalness={0.1} />
      </mesh>
      {trees.map(({ geometry, x, z, turn }) => (
        <mesh key={`${x} ${z}`} geometry={geometry} position={[x, 0, z]} rotation={[0, turn, 0]} material={PLANT_MATERIAL} castShadow receiveShadow raycast={noRaycast} userData={{ [UNTRACED]: true }} />
      ))}
    </>
  )
}

/**
 * v45 (SPEC v45 E1..E6): the neighbours' shadows on the ground, New look only: one see-through black mesh, built again
 * only when the street or the sun changes (never on an edit of the house). v51: at night they are the moon's, which
 * stands still; under cloud there are none.
 */
function NeighbourShadows({ street, lot }: { street: StreetModel; lot: Lot }) {
  const latitude = useView((v) => v.site.latitude)
  const north = useView((v) => v.site.north)
  const { elevation, toSun, overcast } = useSkyNow({ latitude, north })
  const moon = elevation <= SUN_GONE
  const opacity = overcast ? 0 : moon ? MOON_DARKNESS * moonShare(elevation) : shadowOpacity(elevation)
  const up = opacity > 0
  // By its values: the moon's stay the same from dusk to dawn, and are not built again.
  const [x, y, z] = moon ? TO_MOON.toArray() : toSun
  const geometry = useMemo(() => (up ? flatShadowGeometry(flatShadows(street, lot, [x, y, z])) : null), [street, lot, x, y, z, up])
  useEffect(() => () => geometry?.dispose(), [geometry])
  if (!geometry) return null
  return (
    // drawn first of the see-through things (it lies on the ground under them all): not by distance, which three takes
    // from its bounds' centre and would put it before or after the house's glass as the camera moves
    <mesh geometry={geometry} renderOrder={-1} raycast={noRaycast} userData={{ [UNTRACED]: true }}>
      <meshBasicMaterial color="#000000" transparent opacity={opacity} depthWrite={false} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
    </mesh>
  )
}

/** the warm white of the street's lamps, and how much brighter their light makes the ground it falls on */
const LAMP = '#ffd9a0'
const LAMP_GLOW = 14
const POOL = '#ffac52'
const POOL_GAIN = 20
/** how brightly a neighbour's lit window shows */
const WINDOW_GLOW = 0.9

/**
 * v51 (SPEC v51 rule 7): the street's lamps and most of the neighbours' windows, lit as the sun goes down, by the slider
 * as by the button. The street's own part is built as its evening begins, and no edit of the house builds it again.
 */
function StreetNight({ street, lot, surfaces }: { street: StreetModel; lot: Lot; surfaces: Surfaces }) {
  const latitude = useView((v) => v.site.latitude)
  const north = useView((v) => v.site.north)
  const lit = lampShare(useSkyNow({ latitude, north }).elevation)
  const on = lit > 0
  const parts = useMemo(() => {
    if (!on) return null
    const light = lampLight(street)
    const { carriage, sidewalk, kerb, grass, driveways } = surfaces
    return {
      windows: litWindows(housesOf(street)),
      heads: lampHeads(street),
      map: light?.map,
      ground: light && litGround([carriage, sidewalk, kerb, ...grass], light),
      driveways: light && litGround([driveways], light),
      light,
    }
  }, [street, surfaces, on])
  useEffect(() => () => [parts?.windows, parts?.heads, parts?.map, parts?.ground, parts?.driveways].forEach((made) => made?.dispose()), [parts])
  // Our own lawn, with the holes the sunken floors make in it (as the Diorama draws it).
  const pitKey = useView((v) => JSON.stringify(pitsOf(v)))
  const lawn = useMemo(() => {
    if (!parts?.light) return null
    const pits = JSON.parse(pitKey) as Pit[]
    if (pits.length === 0) return litGround([{ minX: -lot.w / 2, maxX: lot.w / 2, minZ: -lot.d / 2, maxZ: lot.d / 2 }], parts.light)
    const holed = holedGeometry(groundPieces(0, -BANDS[0].thickness, pits)[0], { lot })
    const lit = litGround([holed], parts.light)
    holed.dispose()
    return lit
  }, [parts, pitKey, lot])
  useEffect(() => () => lawn?.dispose(), [lawn])
  if (!parts) return null
  const common = { raycast: noRaycast, userData: { [UNTRACED]: true } }
  const over = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false } as const
  return (
    <>
      {/* After the panes they are added to, which the solid things' own order does not promise. */}
      {parts.windows ? (
        <mesh geometry={parts.windows} renderOrder={1} {...common}>
          <meshBasicMaterial vertexColors color={[WINDOW_GLOW * lit, WINDOW_GLOW * lit, WINDOW_GLOW * lit]} {...ADDED} opacity={lit} {...over} />
        </mesh>
      ) : null}
      {parts.heads ? (
        <mesh geometry={parts.heads} {...common}>
          <Glowing color={LAMP} strength={LAMP_GLOW * lit} {...MARKED} opacity={1 + lit} />
        </mesh>
      ) : null}
      {/* The ground under a lamp shows more of its own colour: what is drawn there is multiplied, not painted over. It is
          drawn just where the ground is, a hair forward: any more, and it would show on a floor a centimetre over it. */}
      {[parts.ground, lawn, parts.driveways].map((geometry, i) =>
        geometry ? (
          <mesh key={i} geometry={geometry} renderOrder={-1} {...common}>
            <Glowing color={POOL} strength={POOL_GAIN * lit} map={parts.map} side={FrontSide} transparent blending={CustomBlending} blendSrc={DstColorFactor} blendDst={OneFactor} {...NO_MARK} depthWrite={false} polygonOffset polygonOffsetFactor={geometry === parts.driveways ? LIFTED.polygonOffsetFactor : 0} polygonOffsetUnits={-3} />
          </mesh>
        ) : null,
      )}
    </>
  )
}

/** A plain material in `color`, `strength` times as bright. */
function Glowing({ color, strength, ...rest }: { color: string; strength: number } & Omit<ThreeElements['meshBasicMaterial'], 'color'>) {
  const shown = useMemo(() => new Color(color).multiplyScalar(strength), [color, strength])
  return <meshBasicMaterial color={shown} side={DoubleSide} {...rest} />
}

function Street({ lot, context }: { lot: Lot; context: StreetContext }) {
  // Rebuilt only when the context or the lot changes (SPEC v23 S1): the house's own edits never touch it.
  const street = useMemo(() => streetContext(lot, context), [lot, context])
  const surfaces = useMemo(() => streetSurfaces(lot, street), [lot, street])
  useEffect(
    () => () => {
      surfaces.carriage.dispose()
      surfaces.sidewalk.dispose()
      surfaces.kerb.dispose()
      surfaces.driveways.dispose()
    },
    [surfaces],
  )
  const mode = useUI((s) => s.cameraMode)
  const isNew = effectiveLook(useLook(), mode) === 'new'
  // read apart from the context, so the switch never rebuilds the street model (SPEC v47 rule 14)
  const hex = useView((v) => v.site?.context?.hex !== false)
  const materials = useSurfaceMaterials(isNew, hex)
  // Elevation draws the house alone: the neighbours across the road would stand between it and the camera.
  const elevation = mode === 'elevation'
  return (
    <>
      <Ground lot={lot} extent={street.extent} surfaces={surfaces} />
      <mesh geometry={surfaces.carriage} material={materials.carriage} receiveShadow raycast={noRaycast} />
      <mesh geometry={surfaces.sidewalk} material={materials.sidewalk} receiveShadow raycast={noRaycast} />
      <mesh geometry={surfaces.kerb} material={materials.kerb} receiveShadow raycast={noRaycast} />
      <mesh geometry={surfaces.driveways} material={materials.driveway} receiveShadow raycast={noRaycast} />
      {isNew ? <NeighbourShadows street={street} lot={lot} /> : null}
      {elevation ? null : <Neighbours street={street} cast={!isNew} />}
      {isNew ? <StreetNight street={street} lot={lot} surfaces={surfaces} /> : null}
    </>
  )
}

export function StreetLayer() {
  const w = useView((v) => lotOf(v).w)
  const d = useView((v) => lotOf(v).d)
  const lot = useMemo(() => ({ w, d }), [w, d])
  // by its values: every commit clones the doc, so the context object is new after any edit, and the street (rebuilt
  // only when the context or the lot changes, SPEC v23 S1) must not follow it
  const streets = useView((v) => v.site?.context?.streets.join(',') ?? '')
  const seed = useView((v) => v.site?.context?.seed ?? 0)
  const wind = useView((v) => v.site?.context?.wind ?? 0)
  const style = useView((v) => v.site?.context?.style)
  const context = useMemo(
    (): StreetContext | undefined => (streets ? { streets: streets.split(',') as StreetSide[], seed, wind, ...(style ? { style } : {}) } : undefined),
    [streets, seed, wind, style],
  )
  if (!context) return null
  return (
    // Scenery: the shadow box and houseBounds leave the street out (scene/sky/sunLight).
    <group userData={{ scenery: true }}>
      <Street lot={lot} context={context} />
    </group>
  )
}
