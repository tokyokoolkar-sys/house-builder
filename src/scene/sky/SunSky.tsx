// The New look's light (SPEC v21 21c): a sun from the site and the time of day, the sky that follows it, the same sky as
// environment light, and a shadow camera fitted to the house.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Color, Vector3, type DirectionalLight, type Group, type Mesh, type WebGLRenderer } from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { useHouse } from '../../core/store'
import { sunToward } from '../../core/sun'
import { useSunSettings } from '../../core/sunSettings'
import { useUI } from '../../core/ui'
import { GRASS, INDOOR_GROUND, SKY } from '../Lights'
import { createEnvironmentBuilder, type EnvironmentBuilder, type EnvironmentMap } from './environment'
import { stir } from '../rest'
import { LightPool } from './LightPool'
import { useKeptShadow } from './shadowKeeper'
import { ENV_INTENSITY, ENV_INTENSITY_WALK, fillStrength, fitShadow, houseBounds, noteSky, skyLight, sunColor, sunFade, sunIntensity, type Bounds } from './sunLight'

/** at most five rebuilds a second while the sun moves */
const ENV_INTERVAL_MS = 200
/** the house's bounds are taken again this long after the doc last changed */
const BOUNDS_DELAY_MS = 250
/** the sky box follows the camera; this size stays inside the camera's far plane (250) */
const SKY_SIZE = 200

const noRaycast = () => null

/** A shadow that changed is something that moved (rest.ts). */
const stirred = () => stir()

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
function useSkyEnvironment(toSun: Vector3, elevation: number, createBuilder: SkyKit['createEnvironmentBuilder']) {
  const gl = useThree((s) => s.gl)
  // The scene is set through the store's getter: it is three's object, changed in place, not React state.
  const get = useThree((s) => s.get)
  const walking = useUI((s) => s.cameraMode === 'walk')
  const builder = useRef<EnvironmentBuilder | null>(null)
  const map = useRef<EnvironmentMap | null>(null)
  const lastBuild = useRef(-Infinity)

  useEffect(() => {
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
    get().scene.environmentIntensity = walking ? ENV_INTENSITY_WALK : ENV_INTENSITY
  }, [get, walking])

  useEffect(() => {
    const wait = Math.max(0, lastBuild.current + ENV_INTERVAL_MS - performance.now())
    const id = setTimeout(() => {
      if (!builder.current) return
      lastBuild.current = performance.now()
      const light = skyLight(elevation, walking)
      const next = builder.current.build(toSun, sunFade(elevation), light)
      noteSky(next.texture, { light, walking })
      const old = map.current
      map.current = next
      get().scene.environment = next.texture
      old?.dispose()
    }, wait)
    return () => clearTimeout(id)
  }, [get, toSun, elevation, walking])
}

/** New's sun, sky, fill and environment. */
export function SunSky({ content, kit = WEBGL_SKY }: { content: RefObject<Group | null>; kit?: SkyKit }) {
  const day = useSunSettings((s) => s.day)
  const hour = useSunSettings((s) => s.hour)
  const latitude = useHouse((s) => s.doc.site.latitude)
  const north = useHouse((s) => s.doc.site.north)
  const walking = useUI((s) => s.cameraMode === 'walk')
  const { elevation, toSun } = useMemo(() => {
    const sun = sunToward(day, hour, latitude, north)
    return { elevation: sun.elevation, toSun: new Vector3(...sun.toSun) }
  }, [day, hour, latitude, north])
  useSkyEnvironment(toSun, elevation, kit.createEnvironmentBuilder)

  const sky = useMemo(() => {
    const box = kit.createSky()
    box.mesh.scale.setScalar(SKY_SIZE)
    box.mesh.frustumCulled = false
    box.mesh.raycast = noRaycast
    return box
  }, [kit])
  useEffect(() => () => sky.dispose(), [sky])
  useEffect(() => {
    sky.setSun(toSun)
  }, [sky, toSun])
  // The box is drawn at the far plane wherever it is; following the camera keeps the camera inside it.
  useFrame(({ camera }) => {
    sky.mesh.position.copy(camera.position)
  })

  const bounds = useHouseBounds(content)
  const fit = useMemo(() => fitShadow(bounds, toSun), [bounds, toSun])
  const light = useRef<DirectionalLight>(null)
  useLayoutEffect(() => {
    const sun = light.current
    if (!sun) return
    sun.position.copy(fit.position)
    // The target is not in the scene, so its matrix is brought up to date here.
    sun.target.position.copy(fit.target)
    sun.target.updateMatrixWorld()
    const camera = sun.shadow.camera
    Object.assign(camera, { left: fit.left, right: fit.right, top: fit.top, bottom: fit.bottom, near: fit.near, far: fit.far })
    camera.updateProjectionMatrix()
  }, [fit])

  useKeptShadow(light, stirred)

  const color = useMemo(() => sunColor(elevation, new Color()), [elevation])
  return (
    <>
      <primitive object={sky.mesh} />
      <hemisphereLight args={[SKY, walking ? INDOOR_GROUND : GRASS, fillStrength(elevation, walking)]} />
      <directionalLight
        ref={light}
        color={color}
        intensity={sunIntensity(elevation)}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-radius={5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
      {/* v21: the fixtures' lights, a fixed pool made once with New's lighting (SPEC v21 L5). */}
      <LightPool />
    </>
  )
}
