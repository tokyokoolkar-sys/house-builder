// The WebGPU sky (ROADMAP B4): three's GLSL `Sky` cannot draw on WebGPURenderer, so the node version
// (SkyMesh, the same uniforms and defaults) draws the background, and WebGPU's own PMREMGenerator makes the
// environment from it, as environment.ts does for WebGL. Loaded only when WebGPU is the renderer.
import { Scene, type DirectionalLight, type DirectionalLightShadow, type WebGLRenderer } from 'three'
import { min, shadow } from 'three/tsl'
import { SkyMesh } from 'three/examples/jsm/objects/SkyMesh.js'
import { PMREMGenerator, type CubeRenderTarget, type Node, type RenderTarget, type WebGPURenderer } from 'three/webgpu'
import { createDomes } from './domes'
import { createGround, MAP_DOMES, type EnvironmentBuilder } from './environment'
import { drawPlainly } from './plainShadow'
import type { SkyKit } from './SunSky'

/** what makes a shadow node's map (ShadowNode), which three's types leave out */
interface MapMaker {
  setupRenderTarget: (...how: unknown[]) => { shadowMap: RenderTarget }
}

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

/**
 * environment.ts's builder, with SkyMesh and WebGPU's PMREM. It draws over one map: WebGPURenderer keeps what it made
 * for each object by the environment's texture, so a new one had every shader in view made again (a fifth of a second
 * in the 40-room house, at each press of a mood and five times a second while the time is dragged).
 */
function createGpuEnvironmentBuilder(renderer: WebGPURenderer): EnvironmentBuilder {
  const pmrem = new PMREMGenerator(renderer)
  const scene = new Scene()
  const sky = stillSky()
  sky.scale.setScalar(10)
  sky.showSunDisc.value = 0
  const ground = createGround()
  const domes = createDomes(MAP_DOMES)
  scene.add(sky, domes.object, ...ground.meshes)
  let map: CubeRenderTarget | null = null
  return {
    build: (toSun, daylight, light, state) => {
      sky.visible = !domes.set(state)
      sky.sunPosition.value.copy(toSun)
      ground.set(daylight, light)
      map = pmrem.fromScene(scene, 0, 0.1, 100, { renderTarget: map })
      // three frees a target's picture through the target it names, and a cube's names none (afterCompile.ts).
      Object.assign(map.texture, { renderTarget: map })
      return map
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
  bounces: true,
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
  // The street's light stays out of the scene: one more would be one more in every shader.
  joinStreet: (sun, street) => {
    const its = sun.shadow as DirectionalLightShadow & { shadowNode?: Node }
    if (its.shadowNode) return
    const maps = new Set<RenderTarget>()
    // A shadow's node is a number, or a colour under a coloured pane, which nothing here has; the types know neither.
    const of = (light: DirectionalLight) => {
      const node = drawPlainly(shadow(light, light.shadow)) as unknown as Node<'float'> & MapMaker
      const make = node.setupRenderTarget
      node.setupRenderTarget = (...how) => {
        const made = make.apply(node, how)
        maps.add(made.shadowMap)
        return made
      }
      return node
    }
    const both = [of(sun), of(street)] as const
    its.shadowNode = min(...both)
    // As the sun goes, three disposes of its shadow's node, which here is the smaller of the two and passes nothing on to
    // them. Every map they ever made goes too, each time: a compile in the background makes them anew (afterCompile.ts).
    sun.addEventListener('dispose', () => {
      for (const node of both) node.dispose()
      for (const map of maps) map.dispose()
    })
  },
}
