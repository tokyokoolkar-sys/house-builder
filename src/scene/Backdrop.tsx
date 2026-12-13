import { backdropTexture } from './backdropTexture'

/** A warm studio backdrop with no horizon line. Classic's background. */
export function Backdrop() {
  return <primitive attach="background" object={backdropTexture()} />
}
