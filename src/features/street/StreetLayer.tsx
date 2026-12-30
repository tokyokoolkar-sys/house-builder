// v23 (SPEC v23 S1, S2), v45 (SPEC v45 phase C): the street round the lot, drawn from the site's context and the lot.
// It is scenery: never picked, never snapped to, not in the doc, and left out of the New sun's shadow fit. Without a
// context it draws nothing, so a house standing alone looks exactly as before.
import { useFrame, type ThreeElements } from '@react-three/fiber'
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Color, CustomBlending, DstColorFactor, DoubleSide, FrontSide, type Group, Mesh, MeshStandardMaterial, OneFactor } from 'three'
import { useClay } from '../../core/clay'
import { useSkyNow } from '../../core/sunSettings'
import { effectiveLook, useLook } from '../../core/look'
import { lotOf } from '../../core/lot'
import type { StreetContext, StreetSide } from '../../core/types'
import { useUI } from '../../core/ui'
import { useView } from '../../core/view'
import { ADDED, MARKED, NO_MARK } from '../../scene/atmosphere/glow'
import { UNTRACED } from '../../scene/gi/giSource'
import { makesAhead, shadersFor } from '../../scene/gi/shapesAhead'
import { stir } from '../../scene/rest'
import { lampShare } from '../../scene/sky/nightLight'
import { BANDS } from '../../scene/groundBands'
import { groundPieces, holedGeometry, type Pit, pitsOf } from '../floors/groundPits'
import { PLANT_MATERIAL } from '../plants/plantGeometry'
import { setUp, type SettingUp } from './settingUp'
import { haveStreet, isMaking, letGoOfStreet, makeOn, showNext, showStreet, useStanding } from './standing'
import { litGround } from './streetNight'
import { disposeStreet, groundMap, type MadeStreet, nightOf } from './streetMade'
import { paint } from './neighbours/neighbourGeometry'
import { paletteFor } from './neighbours/paints'
import { StreetHull, StreetMesh } from './StreetMesh'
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
function Ground({ bands }: { bands: MadeStreet['ground'] }) {
  return (
    <>
      {bands.map((geometry, i) => (
        <mesh key={BANDS[i].base} geometry={geometry} receiveShadow raycast={noRaycast}>
          <meshStandardMaterial map={groundMap(i)} roughness={0.95} />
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

/**
 * v53 (SPEC v53 rules 9 to 11, 26): the houses and the poles, painted in clay or in its two quiet tones, and the plants
 * one by one (v52: each is grown, and one behind the camera is not drawn). Bounced light meets the houses' hull alone.
 */
function Neighbours({ made: { houses, wires, plants }, isNew }: { made: MadeStreet; isNew: boolean }) {
  const palette = paletteFor(useClay())
  useMemo(() => Object.values(houses).forEach((g) => paint(g, palette)), [houses, palette])
  return (
    <>
      <StreetMesh geometry={houses.solid} isNew={isNew}>
        <meshStandardMaterial vertexColors roughness={0.88} />
      </StreetMesh>
      <StreetMesh geometry={houses.glass} isNew={isNew}>
        <meshStandardMaterial vertexColors roughness={0.2} metalness={0.1} />
      </StreetMesh>
      {isNew ? <StreetHull geometry={houses.hull} /> : null}
      <StreetMesh geometry={houses.poles} isNew={isNew}>
        <meshStandardMaterial vertexColors roughness={0.88} />
      </StreetMesh>
      {wires ? <Wires {...wires} colour={palette.dark} /> : null}
      {/* By number: a plant's mesh goes on as another's in the next street, for setting up two hundred new ones held up its picture. */}
      {plants.map(({ geometry, x, y, z, turn }, i) => (
        <StreetMesh key={i} geometry={geometry} position={[x, y, z]} rotation={[0, turn, 0]} material={PLANT_MATERIAL} isNew={isNew} />
      ))}
    </>
  )
}

/** v53 (SPEC v53 rule 27): what hangs from one of the tight street's poles to the next. */
function Wires({ cables, threads, colour }: NonNullable<MadeStreet['wires']> & { colour: string }) {
  // A wire is thinner than a point of the shadow's map, where it would leave a row of dots: it casts none.
  const common = { raycast: noRaycast, userData: { [UNTRACED]: true } }
  return (
    <>
      <mesh geometry={cables} {...common}>
        <meshStandardMaterial color={colour} roughness={0.88} />
      </mesh>
      <lineSegments geometry={threads} {...common}>
        <meshStandardMaterial color={colour} roughness={0.88} />
      </lineSegments>
    </>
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
 * as by the button. The street's own part is kept with the street, and no edit of the house builds it again.
 */
function StreetNight({ made }: { made: MadeStreet }) {
  const { lot } = made
  const latitude = useView((v) => v.site.latitude)
  const north = useView((v) => v.site.north)
  const lit = lampShare(useSkyNow({ latitude, north }).elevation)
  const on = lit > 0
  const parts = useMemo(() => (on ? nightOf(made) : null), [made, on])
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
  // The lit panes are copies of the drawn ones, so one step of depth puts them in front. Never by their slope as well: seen
  // from the side or far off, that carries them past the blind a centimetre before them.
  const over = { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -1, depthWrite: false } as const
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
            <Glowing color={POOL} strength={POOL_GAIN * lit} map={parts.light?.map} side={FrontSide} transparent blending={CustomBlending} blendSrc={DstColorFactor} blendDst={OneFactor} {...NO_MARK} depthWrite={false} polygonOffset polygonOffsetFactor={geometry === parts.driveways ? LIFTED.polygonOffsetFactor : 0} polygonOffsetUnits={-3} />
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

function Street({ made }: { made: MadeStreet }) {
  const { surfaces } = made
  useEffect(() => () => disposeStreet(made), [made])
  const mode = useUI((s) => s.cameraMode)
  const isNew = effectiveLook(useLook(), mode) === 'new'
  // read apart from the context, so the switch never rebuilds the street model (SPEC v47 rule 14)
  const hex = useView((v) => v.site?.context?.hex !== false)
  const materials = useSurfaceMaterials(isNew, hex)
  // Elevation draws the house alone: the neighbours across the road would stand between it and the camera.
  const elevation = mode === 'elevation'
  return (
    <>
      <Ground bands={made.ground} />
      <mesh geometry={surfaces.carriage} material={materials.carriage} receiveShadow raycast={noRaycast} />
      <mesh geometry={surfaces.sidewalk} material={materials.sidewalk} receiveShadow raycast={noRaycast} />
      <mesh geometry={surfaces.kerb} material={materials.kerb} receiveShadow raycast={noRaycast} />
      <mesh geometry={surfaces.driveways} material={materials.driveway} receiveShadow raycast={noRaycast} />
      {elevation ? null : <Neighbours made={made} isNew={isNew} />}
      {isNew ? <StreetNight made={made} /> : null}
    </>
  )
}

/** What a picture gives to a street that is being made, in ms: less after one that was slow, more after one that was not. */
const ROOM = { least: 2, most: 8, slow: 0.028 }
/** no first street waits longer than this for its pictures, its shaders and all else it is drawn with (ms) */
const SHADERS_IN = 3000

/** Goes on with a street that is being made, in every picture. */
function useMaking(isNew: boolean) {
  const room = useRef(ROOM.least)
  useFrame((_, delta) => {
    if (!isMaking()) return
    stir()
    // Their maps come meanwhile: a first street waits for them (useAllFirst). Classic has none.
    if (isNew && makesAhead()) requestStreetTextures()
    room.current = delta > ROOM.slow ? Math.max(ROOM.least, room.current / 2) : Math.min(ROOM.most, room.current + 1)
    makeOn(room.current, makesAhead())
  })
}

/** While `on`, sets up what is drawn under `root`, some of it in every picture, and calls `then` when all of it is. */
function useSetUp(root: RefObject<Group | null>, on: boolean, then: () => void) {
  const setting = useRef<SettingUp | null>(null)
  // Its end comes with the picture in which the street shows, whatever has brought that about: no mesh stays as it is set up.
  useLayoutEffect(() => {
    if (!on || !root.current) return
    const now = (setting.current = setUp(root.current))
    return () => {
      setting.current = null
      now.done()
    }
  }, [root, on])
  // Before Bounced light looks for what is new in the picture, for that has to be marked before it is first drawn (ddgiSystem's markNew).
  useFrame(() => {
    if (!setting.current) return
    stir()
    if (setting.current.step()) then()
  }, -1)
}

/** Reads of a shape what the houses' own materials read, so three makes the same buffers for it. */
const AS_HOUSES = new MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })

/**
 * The shapes that the next street brings: its plants, and its houses, which are joined to the largest shapes of it. Its ground is
 * little, and comes with the street.
 */
function NextShapes({ made, before }: { made: MadeStreet; before: MadeStreet }) {
  const inside = useRef<Group>(null)
  const shapes = useMemo(() => {
    const there = new Set(before.plants.map(({ geometry }) => geometry))
    const plants = [...new Set(made.plants.map(({ geometry }) => geometry))].filter((geometry) => !there.has(geometry))
    return [...Object.values(made.houses).map((geometry) => ({ geometry, material: AS_HOUSES })), ...plants.map((geometry) => ({ geometry, material: PLANT_MATERIAL }))]
  }, [made, before])
  useSetUp(inside, true, () => showNext(made))
  // Dropped, it never stands, and only what stands is let go of as it leaves (Street).
  useLayoutEffect(() => () => {
    if (useStanding.getState().standing?.made !== made) disposeStreet(made)
  }, [made])
  return (
    <group ref={inside} visible={false}>
      {shapes.map(({ geometry, material }) => (
        <mesh key={geometry.uuid} geometry={geometry} material={material} receiveShadow frustumCulled={false} raycast={noRaycast} userData={{ [UNTRACED]: true }} />
      ))}
    </group>
  )
}

/** three lets go of a shader with the last mesh drawn with it, so a street where none stood needs new ones: they and all else it is drawn with are made before it shows. */
function useAllFirst(hidden: MadeStreet | null, isNew: boolean) {
  const inside = useRef<Group>(null)
  const [withShaders, setWithShaders] = useState<MadeStreet | null>(null)
  useSetUp(inside, hidden !== null && withShaders === hidden, () => hidden && showStreet(hidden))
  // The photos of its road bring shaders of their own, and are on their way since it was mounted (useSurfaceMaterials).
  const loading = useStreetTextures((s) => isNew && s.status === 'loading')
  useEffect(() => {
    if (!hidden) return
    const late = setTimeout(() => showStreet(hidden), SHADERS_IN)
    return () => clearTimeout(late)
  }, [hidden])
  useEffect(() => {
    // Asked now: the street's own effects, which send for them, have just run.
    if (!hidden || (isNew && useStreetTextures.getState().status === 'loading')) return
    const drawn: Mesh[] = []
    inside.current?.traverse((object) => {
      if (object instanceof Mesh && object.layers.isEnabled(0)) drawn.push(object)
    })
    shadersFor(...drawn)
      .catch((error: unknown) => console.warn('Making the shaders of a street ahead failed', error))
      .finally(() => setWithShaders(hidden))
  }, [hidden, loading, isNew])
  return inside
}

export function StreetLayer() {
  const w = useView((v) => lotOf(v).w)
  const d = useView((v) => lotOf(v).d)
  const lot = useMemo(() => ({ w, d }), [w, d])
  // by its values: every commit clones the doc, so the context object is new after any edit, and the street (rebuilt
  // only when the context or the lot changes, SPEC v23 S1) must not follow it
  const streets = useView((v) => v.site?.context?.streets.join(',') ?? '')
  const seed = useView((v) => v.site?.context?.seed ?? 0)
  const style = useView((v) => v.site?.context?.style)
  // The wind moves nothing here, so another one never builds the street, or draws its shadow, again (SPEC v53 rule 3).
  const context = useMemo(
    (): StreetContext | undefined => (streets ? { streets: streets.split(',') as StreetSide[], seed, wind: 0, ...(style ? { style } : {}) } : undefined),
    [streets, seed, style],
  )
  const of = JSON.stringify([w, d, streets, seed, style])
  // Before the next picture: another lot never has the old street round it, nor is there one after None.
  useLayoutEffect(() => haveStreet(lot, context, of), [lot, context, of])
  useLayoutEffect(() => () => letGoOfStreet(), [])
  const mode = useUI((s) => s.cameraMode)
  const isNew = effectiveLook(useLook(), mode) === 'new'
  useMaking(isNew)
  const standing = useStanding((s) => s.standing)
  const next = useStanding((s) => s.next)
  const inside = useAllFirst(standing && !standing.shown ? standing.made : null, isNew)
  if (!standing) return null
  return (
    // Scenery: the shadow box and houseBounds leave the street out (scene/sky/sunLight).
    <group ref={inside} userData={{ scenery: true }} visible={standing.shown}>
      <Street made={standing.made} />
      {next ? <NextShapes key={next.of} made={next.made} before={standing.made} /> : null}
    </group>
  )
}
