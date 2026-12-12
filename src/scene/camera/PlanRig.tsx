import { OrbitRig } from './OrbitRig'

/**
 * The Plan camera mode (SPEC v14 rule 7). Until it is built, the orbit camera, so the mode still has a camera.
 * v14 track P builds this.
 */
export function PlanRig() {
  return <OrbitRig />
}
