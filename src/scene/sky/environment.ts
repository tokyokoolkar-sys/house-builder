// The New look's environment light (SPEC v21 21c, C5): the sky above a ground of grass, through PMREM into
// scene.environment. One generator and one small scene, kept and re-rendered as the sun moves.
import { CircleGeometry, Color, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, type Texture, type Vector3, type WebGLRenderer } from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import { GRASS } from '../Lights'

/** the ground's share of its daylight colour at night: dim, as the sky is */
export const NIGHT_GROUND = 0.05

/** PMREM's render target: WebGL's, or the WebGPU trial's cube target. */
export interface EnvironmentMap {
  texture: Texture
  dispose(): void
}

export interface EnvironmentBuilder {
  /** A fresh map for this sun; the caller disposes the one it replaces. `daylight` (0..1) dims the ground. */
  build: (toSun: Vector3, daylight: number) => EnvironmentMap
  dispose: () => void
}

export function createEnvironmentBuilder(gl: WebGLRenderer): EnvironmentBuilder {
  const pmrem = new PMREMGenerator(gl)
  const scene = new Scene()
  const sky = new Sky()
  sky.scale.setScalar(10)
  // The disc is a point far brighter than the rest: in a blurred map it only speckles (three's own advice for Sky).
  sky.material.uniforms.showSunDisc.value = 0
  const grass = new Color(GRASS)
  const groundMaterial = new MeshBasicMaterial({ color: grass })
  // A wide disc a metre below the cube camera: everything under the horizon reads as lawn.
  const ground = new Mesh(new CircleGeometry(40, 32).rotateX(-Math.PI / 2), groundMaterial)
  ground.position.y = -1
  scene.add(sky, ground)
  return {
    build: (toSun, daylight) => {
      sky.material.uniforms.sunPosition.value.copy(toSun)
      groundMaterial.color.copy(grass).multiplyScalar(NIGHT_GROUND + (1 - NIGHT_GROUND) * daylight)
      return pmrem.fromScene(scene, 0, 0.1, 100)
    },
    dispose: () => {
      pmrem.dispose()
      sky.geometry.dispose()
      sky.material.dispose()
      ground.geometry.dispose()
      groundMaterial.dispose()
    },
  }
}
