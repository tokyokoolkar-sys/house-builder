import { useMemo } from 'react'
import { radialTexture } from './textures'

/** A warm studio backdrop with no horizon line. Classic's background. */
export function Backdrop() {
  const texture = useMemo(() => radialTexture('#fbf3e4', '#e3cdac'), [])
  return <primitive attach="background" object={texture} />
}
