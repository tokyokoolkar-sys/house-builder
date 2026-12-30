// The New look's light (SPEC v21 21c): a sun from the site and the time of day, the sky that follows it, the same sky as
// environment light, and a shadow camera fitted to the house.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Vector3, type DirectionalLight, type Group, type Mesh, type WebGLRenderer } from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { useBounce } from '../../core/bounce'
import { useHouse } from '../../core/store'
import { useSkyNow } from '../../core/sunSettings'
import { useUI } from '../../core/ui'
import { createEnvironmentBuilder, type EnvironmentBuilder, type EnvironmentMap } from './environment'
import { stir } from '../rest'
import { goldenShare } from '../atmosphere/haze'
import { SUNLIT } from '../rays/sunlit'
import { createDomes, createSunMark, RADIUS, type DomeState } from './domes'
import { useIndoors } from './indoors'
import { LightPool } from './LightPool'
import { cloudDay, fillLight, mainLight, mapSky, nightShare, roomShare } from './nightLight'
import { useKeptShadow } from './shadowKeeper'
import { createStreetLight } from './streetShadow'
import './streetShadowGL'
import { aimShadow, ENV_INTENSITY, ENV_INTENSITY_ROOM, fitShadow, houseBounds, noteSky, SHADOW_EDGE, sunFade, type Bounds, type MapSky } from './sunLight'

/** at most five rebuilds a second while the sun moves */
const ENV_INTERVAL_MS = 200
/** the house's bounds are taken again this long after the doc last changed */
const BOUNDS_DELAY_MS = 250
/** the sky box follows the camera; this size stays inside the camera's far plane (250) */
const SKY_SIZE = 200

const noRaycast = () => null

/** A shadow that changed is something that moved (rest.ts); the sun rays ask whether it was the house (rays/sunlit.ts). */
const stirred = (house: boolean) => {
  if (house) SUNLIT.changes += 1
  stir()
}

/** A sky box and how to point its sun. */
export interface SkyBox {
  mesh: Mesh
  setSun: (toSun: Vector3) => void
  dispose: () => void
}

/** How the sky is made: three's GLSL `Sky` for WebGL, its node version in the WebGPU trial (ROADMAP B4). */
export interface SkyKit {
  createSky: () => SkyBox
  createEnvironmentBuilder: (gl: WebGLRenderer) => EnvironmentBuilder
  /** v53: has the sun take the street's shadow too, before anything is drawn; without it the street's light stands in the scene */
  joinStreet?: (sun: DirectionalLight, street: DirectionalLight) => void
  /** v54: Bounced light can run beside it, and then gives a room's light to the rooms by itself, wherever the walker is */
  bounces?: boolean
}

const WEBGL_SKY: SkyKit = {
  createSky: () => {
    const mesh = new Sky()
    return {
      mesh,
      setSun: (toSun) => void mesh.material.uniforms.sunPosition.value.copy(toSun),
      dispose: () => {
        mesh.geometry.dispose()
        mesh.material.dispose()
      },
    }
  },
  createEnvironmentBuilder,
}

/** An empty lot: a box round the centre, as the shadow fit's least size would make it. */
const EMPTY_BOUNDS: Bounds = { min: new Vector3(0, 0, 0), max: new Vector3(0, 3, 0) }

/**
 * The house's bounds, taken again (throttled) after each change to the doc, and after each change that shows or hides
 * parts of it without changing the doc: the active level, the cutaway, and the camera mode.
 */
function useHouseBounds(content: RefObject<Group | null>): Bounds {
  const [bounds, setBounds] = useState<Bounds>(EMPTY_BOUNDS)
  const doc = useHouse((s) => s.doc)
  const activeLevelId = useUI((s) => s.activeLevelId)
  const cutaway = useUI((s) => s.cutaway)
  const cameraMode = useUI((s) => s.cameraMode)
  useEffect(() => {
    // After the layers have drawn the change.
    const id = setTimeout(() => {
      const root = content.current
      if (!root) return
      const box = houseBounds(root)
      setBounds(box.isEmpty() ? EMPTY_BOUNDS : { min: box.min, max: box.max })
    }, BOUNDS_DELAY_MS)
    return () => clearTimeout(id)
  }, [doc, activeLevelId, cutaway, cameraMode, content])
  return bounds
}

/** scene.environment from the sky, rebuilt as the sun moves (at most ENV_INTERVAL_MS apart); null again on unmount. */
function useSkyEnvironment(toSun: Vector3, elevation: number, domes: DomeState, sky: MapSky, strength: number, createBuilder: SkyKit['createEnvironmentBuilder']) {
  const gl = useThree((s) => s.gl)
  // The scene is set through the store's getter: it is three's object, changed in place, not React state.
  const get = useThree((s) => s.get)
  const builder = useRef<EnvironmentBuilder | null>(null)
  const map = useRef<EnvironmentMap | null>(null)
  const lastBuild = useRef(-Infinity)

  useLayoutEffect(() => {
    builder.current = createBuilder(gl)
    return () => {
      const scene = get().scene
      // Classic has no environment (SPEC v21 rule 1).
      scene.environment = null
      scene.environmentIntensity = 1
      map.current?.dispose()
      map.current = null
      builder.current?.dispose()
      builder.current = null
    }
  }, [gl, get, createBuilder])

  useEffect(() => {
    get().scene.environmentIntensity = strength
  }, [get, strength])

  useLayoutEffect(() => {
    const build = () => {
      if (!builder.current) return
      lastBuild.current = performance.now()
      const next = builder.current.build(toSun, domes.overcast ? domes.cloudDay : sunFade(elevation), sky.light, domes)
      noteSky(next.texture, sky)
      const old = map.current
      map.current = next
      get().scene.environment = next.texture
      if (old !== next) old?.dispose()
    }
    // v57: the first before New's first picture: drawn without it, every surface would have two shaders made, one after the other.
    if (!map.current) return build()
    const id = setTimeout(build, Math.max(0, lastBuild.current + ENV_INTERVAL_MS - performance.now()))
    return () => clearTimeout(id)
  }, [get, toSun, elevation, domes, sky])
}

/** New's sun, sky, fill and environment; v51: its moon, stars and clouds too. */
export function SunSky({ content, kit = WEBGL_SKY }: { content: RefObject<Group | null>; kit?: SkyKit }) {
  const latitude = useHouse((s) => s.doc.site.latitude)
  const north = useHouse((s) => s.doc.site.north)
  const walking = useUI((s) => s.cameraMode === 'walk')
  const now = useSkyNow({ latitude, north })
  const { elevation, overcast } = now
  const toSun = useMemo(() => new Vector3(...now.toSun), [now])
  const over = useMemo((): DomeState => ({ night: nightShare(elevation), overcast, cloudDay: cloudDay(elevation) }), [elevation, overcast])
  // v54: a room's light and the outdoors' are two. Bounced light knows which of its probes are in a room, so the map
  // stays the outdoors'; without it nothing in the scene does, and the light goes with the walker.
  const bounced = useBounce() === 'on' && kit.bounces === true
  const indoors = useIndoors(walking)
  const room = roomShare(elevation, walking, indoors)
  const mapRoom = bounced ? roomShare(elevation, walking, 0) : room
  const mapped = useMemo(() => mapSky(elevation, overcast, walking, mapRoom), [elevation, overcast, walking, mapRoom])
  useSkyEnvironment(toSun, elevation, over, mapped, ENV_INTENSITY + (ENV_INTENSITY_ROOM - ENV_INTENSITY) * room, kit.createEnvironmentBuilder)

  const sky = useMemo(() => {
    const box = kit.createSky()
    box.mesh.scale.setScalar(SKY_SIZE)
    box.mesh.frustumCulled = false
    box.mesh.raycast = noRaycast
    return box
  }, [kit])
  useEffect(() => () => sky.dispose(), [sky])
  const domes = useMemo(() => createDomes(), [])
  const mark = useMemo(() => createSunMark(), [])
  useEffect(
    () => () => {
      domes.dispose()
      mark.dispose()
    },
    [domes, mark],
  )
  useLayoutEffect(() => {
    sky.setSun(toSun)
    domes.set(over)
    mark.set(toSun, overcast ? 0 : goldenShare(elevation))
  }, [sky, domes, mark, toSun, over, elevation, overcast])
  // The box is drawn at the far plane wherever it is; following the camera keeps the camera inside it.
  useFrame(({ camera }) => {
    sky.mesh.position.copy(camera.position)
    domes.object.position.copy(camera.position)
    // Just within the far plane, which a street pushes out (camera/streetFar.ts): nearer, they would cover its far end.
    domes.object.scale.setScalar((camera.far - 5) / RADIUS)
  })

  const bounds = useHouseBounds(content)
  const main = useMemo(() => mainLight(elevation, toSun, overcast), [elevation, toSun, overcast])
  const fit = useMemo(() => fitShadow(bounds, main.toward), [bounds, main])
  const light = useRef<DirectionalLight>(null)
  useLayoutEffect(() => {
    if (light.current) aimShadow(light.current, fit)
  }, [fit])

  const street = useMemo(() => createStreetLight(), [])
  useEffect(() => () => street.dispose(), [street])
  const { joinStreet } = kit
  useLayoutEffect(() => {
    if (light.current) joinStreet?.(light.current, street)
  }, [joinStreet, street])
  useKeptShadow(light, stirred, street)
  useEffect(() => {
    Object.assign(SUNLIT, { sun: light.current, street, house: content })
    return () => void Object.assign(SUNLIT, { sun: null, street: null, house: null })
  }, [content, street])

  const fill = useMemo(() => fillLight(elevation, room, overcast), [elevation, room, overcast])
  return (
    <>
      {/* v51: a grey sky (one of the domes) stands in for it under cloud. */}
      <primitive object={sky.mesh} visible={!overcast} />
      <primitive object={domes.object}>
        <primitive object={mark.mesh} />
      </primitive>
      <hemisphereLight color={fill.sky} groundColor={fill.ground} intensity={fill.intensity} />
      <directionalLight
        ref={light}
        color={main.color}
        intensity={main.intensity}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-radius={SHADOW_EDGE.radius}
        shadow-bias={SHADOW_EDGE.bias}
        shadow-normalBias={SHADOW_EDGE.normalBias}
      />
      {/* v53: after the sun, which WebGL's lighting counts on (streetShadowGL.ts). */}
      {joinStreet ? null : <primitive object={street} />}
      {/* v21: the fixtures' lights, a fixed pool made once with New's lighting (SPEC v21 L5). */}
      <LightPool />
    </>
  )
}
