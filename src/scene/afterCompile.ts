// v53: three compiles in the background a piece at a time, each drawing with what the scene held as the compile began. A
// light or a sky taken away meanwhile (New left for the plan) was let go of by then, and the pieces that came after made
// its maps again, for nobody: up to 170 MB each time. So whatever has left the scene is let go of once more at the end.
import type { Light, Object3D, RenderTarget, Scene, Texture } from 'three'

export function isWithin(object: Object3D, scene: Object3D): boolean {
  let top = object
  while (top.parent) top = top.parent
  return top === scene
}

/**
 * Notes what `scene` lights with, as a compile begins, and any `more` the compile was given, which may have left by now;
 * call what it returns once that compile has ended, however it did.
 */
export function sweepAfter(scene: Scene, more: readonly Light[] = []): () => void {
  const lights = new Set(more)
  scene.traverse((object) => {
    if ((object as Light).isLight) lights.add(object as Light)
  })
  const environment = scene.environment as (Texture & { renderTarget?: RenderTarget | null }) | null
  return () => {
    for (const light of lights) if (!isWithin(light, scene)) light.dispose()
    if (environment && scene.environment !== environment) (environment.renderTarget ?? environment).dispose()
  }
}
