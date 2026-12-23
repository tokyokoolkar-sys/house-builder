// The New look's environment light (SPEC v21 21c, C5): the sky above a ground of grass, through PMREM into
// scene.environment. One generator and one small scene, kept and re-rendered as the sun moves.
import { BackSide, CircleGeometry, Color, Mesh, MeshBasicMaterial, MultiplyBlending, PMREMGenerator, Scene, SphereGeometry, type Texture, type Vector3, type WebGLRenderer } from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { GRASS } from '../Lights'
import { createDomes, type DomeState } from './domes'

/** the ground's share of its daylight colour at night: dim, as the sky is */
export const NIGHT_GROUND = 0.05

/** PMREM's render target: WebGL's, or the WebGPU trial's cube target. */
export interface EnvironmentMap {
  texture: Texture
  dispose(): void
}

export interface EnvironmentBuilder {
  /**
   * The map for this sun: a fresh one, or the last one drawn over (skyGPU). The caller disposes the one it replaces, and
   * the last. `daylight` (0..1) dims the ground; `sky` (v50, sunLight's skyLight) is what the sky is multiplied by.
   * `domes` (v51) says what hangs over three's sky.
   */
  build: (toSun: Vector3, daylight: number, sky: Color, domes: DomeState) => EnvironmentMap
  dispose: () => void
}

/** What stands under the map's sky and in front of it, the same for both renderers. */
export interface EnvironmentGround {
  meshes: Mesh[]
  set: (daylight: number, sky: Color) => void
  dispose: () => void
}

/**
 * The lawn, and v50's veil: a sphere round the camera that multiplies what is behind it by `sky`. The two skies' own
 * shaders take no strength, and a veil changes both alike. The lawn is divided by as much, so it stays as it is.
 */
export function createGround(): EnvironmentGround {
  const grass = new Color(GRASS)
  const lawn = new MeshBasicMaterial({ color: grass })
  // A wide disc a metre below the cube camera: everything under the horizon reads as lawn.
  const ground = new Mesh(new CircleGeometry(40, 32).rotateX(-Math.PI / 2), lawn)
  ground.position.y = -1
  const tint = new MeshBasicMaterial({ blending: MultiplyBlending, premultipliedAlpha: true, transparent: true, side: BackSide, depthTest: false, depthWrite: false })
  const veil = new Mesh(new SphereGeometry(5, 16, 8), tint)
  return {
    meshes: [ground, veil],
    set: (daylight, sky) => {
      const lit = NIGHT_GROUND + (1 - NIGHT_GROUND) * daylight
      lawn.color.setRGB((grass.r * lit) / sky.r, (grass.g * lit) / sky.g, (grass.b * lit) / sky.b)
      tint.color.copy(sky)
    },
    dispose: () => {
      for (const mesh of [ground, veil]) mesh.geometry.dispose()
      lawn.dispose()
      tint.dispose()
    },
  }
}

/** v51: the domes' size in the map's own small scene: past its lawn, inside its camera's far plane (100) */
export const MAP_DOMES = 0.35

export function createEnvironmentBuilder(gl: WebGLRenderer): EnvironmentBuilder {
  const pmrem = new PMREMGenerator(gl)
  const scene = new Scene()
  const sky = new Sky()
  sky.scale.setScalar(10)
  // The disc is a point far brighter than the rest: in a blurred map it only speckles (three's own advice for Sky).
  sky.material.uniforms.showSunDisc.value = 0
  const ground = createGround()
  const domes = createDomes(MAP_DOMES)
  scene.add(sky, domes.object, ...ground.meshes)
  return {
    build: (toSun, daylight, light, state) => {
      sky.visible = !domes.set(state)
      sky.material.uniforms.sunPosition.value.copy(toSun)
      ground.set(daylight, light)
      return pmrem.fromScene(scene, 0, 0.1, 100)
    },
    dispose: () => {
      pmrem.dispose()
      sky.geometry.dispose()
      sky.material.dispose()
      ground.dispose()
      domes.dispose()
    },
  }
}
