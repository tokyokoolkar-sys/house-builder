// The WebGPU sky (ROADMAP B4): three's GLSL `Sky` cannot draw on WebGPURenderer, so the node version
// (SkyMesh, the same uniforms and defaults) draws the background, and WebGPU's own PMREMGenerator makes the
// environment from it, as environment.ts does for WebGL. Loaded only when WebGPU is the renderer.
import { Scene, type WebGLRenderer } from 'three'
import { SkyMesh } from 'three/examples/jsm/objects/SkyMesh.js'
import { PMREMGenerator, type WebGPURenderer } from 'three/webgpu'
import { createDomes } from './domes'
import { createGround, MAP_DOMES, type EnvironmentBuilder } from './environment'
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
  const ground = createGround()
  const domes = createDomes(MAP_DOMES)
  scene.add(sky, domes.object, ...ground.meshes)
  return {
    build: (toSun, daylight, light, state) => {
      sky.visible = !domes.set(state)
      sky.sunPosition.value.copy(toSun)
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
