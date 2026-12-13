// The WebGPU trial's sky (ROADMAP B4): three's GLSL `Sky` cannot draw on WebGPURenderer, so the node version
// (SkyMesh, the same uniforms and defaults) draws the background, and WebGPU's own PMREMGenerator makes the
// environment from it, as environment.ts does for WebGL. Loaded only with ?renderer=webgpu.
import { CircleGeometry, Color, Mesh, MeshBasicMaterial, Scene, type WebGLRenderer } from 'three'
import { SkyMesh } from 'three/examples/jsm/objects/SkyMesh.js'
import { PMREMGenerator, type WebGPURenderer } from 'three/webgpu'
import { GRASS } from '../Lights'
import { NIGHT_GROUND, type EnvironmentBuilder } from './environment'
import type { SkyKit } from './SunSky'

/**
 * A node sky with WebGL's clouds. SkyMesh drifts its clouds with three's global `time`; WebGL's Sky has a `time`
 * uniform that nothing here moves, so its clouds stand still at time 0. Without drift the two skies, and the light
 * the environment takes from them, are the same (seen 2026-12-14: drifting clouds darkened the lawn after a minute).
 */
function stillSky(): SkyMesh {
  const sky = new SkyMesh()
  sky.cloudSpeed.value = 0
  return sky
}

/** environment.ts's builder, with SkyMesh and WebGPU's PMREM. */
function createGpuEnvironmentBuilder(renderer: WebGPURenderer): EnvironmentBuilder {
  const pmrem = new PMREMGenerator(renderer)
  const scene = new Scene()
  const sky = stillSky()
  sky.scale.setScalar(10)
  sky.showSunDisc.value = 0
  const grass = new Color(GRASS)
  const groundMaterial = new MeshBasicMaterial({ color: grass })
  const ground = new Mesh(new CircleGeometry(40, 32).rotateX(-Math.PI / 2), groundMaterial)
  ground.position.y = -1
  scene.add(sky, ground)
  return {
    build: (toSun, daylight) => {
      sky.sunPosition.value.copy(toSun)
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

export const WEBGPU_SKY: SkyKit = {
  createSky: () => {
    const mesh = stillSky()
    return {
      mesh,
      setSun: (toSun) => void mesh.sunPosition.value.copy(toSun),
      dispose: () => {
        mesh.geometry.dispose()
        mesh.material.dispose()
      },
    }
  },
  // R3F types its renderer as WebGL's; in the trial it is a WebGPURenderer.
  createEnvironmentBuilder: (gl: WebGLRenderer) => createGpuEnvironmentBuilder(gl as unknown as WebGPURenderer),
}
