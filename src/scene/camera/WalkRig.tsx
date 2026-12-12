import { OrbitRig } from './OrbitRig'

/**
 * The Walk camera mode (SPEC v14 rules 9 and 10). Until it is built, the orbit camera, so the mode still has a camera.
 * v14 track W builds this.
 */
export function WalkRig() {
  return <OrbitRig />
}
