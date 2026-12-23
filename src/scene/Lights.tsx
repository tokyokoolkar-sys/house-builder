import { useRef } from 'react'
import type { DirectionalLight } from 'three'
import { LOT_DEFAULT } from '../core/constants'
import { lotReach } from '../core/lot'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { stir } from './rest'
import { useKeptShadow } from './sky/shadowKeeper'

/** Sky and grass: the fill the user signed off for Orbit, Plan and Elevation, where no underside is seen. */
export const SKY = '#fff2dc'
export const GRASS = '#7f8a62'
/**
 * Walk, indoors: a face looking down (a ceiling, a roof's underside) gets only the ground colour, and grass made every
 * ceiling olive. Plaster in shade instead, so a white ceiling reads light warm grey.
 */
export const INDOOR_GROUND = '#c9bfae'
export const HEMI_INTENSITY = 1.35

// The shadow camera must cover the lot seen along the sun: the 24 m lot's half-diagonal is 17 m. v19: on another lot
// the extent, the sun's distance and the shadow camera's depth all scale with its half-diagonal (the same on 24 m).
const SHADOW_EXTENT = 19
const SUN_AT = [-17, 17, 11] as const
const SHADOW_FAR = 60
const DEFAULT_REACH = Math.hypot(LOT_DEFAULT / 2, LOT_DEFAULT / 2)

/** A shadow that changed is something that moved (rest.ts). */
const stirred = () => stir()

/** A warm low sun with soft shadows, filled from sky and grass. */
export function Lights() {
  const walking = useUI((s) => s.cameraMode === 'walk')
  const scale = useHouse((s) => lotReach(s.doc) / DEFAULT_REACH)
  const extent = SHADOW_EXTENT * scale
  const sun = useRef<DirectionalLight>(null)
  useKeptShadow(sun, stirred)
  return (
    <>
      <hemisphereLight args={[SKY, walking ? INDOOR_GROUND : GRASS, HEMI_INTENSITY]} />
      <directionalLight
        ref={sun}
        color="#ffd4a0"
        intensity={2.5}
        position={[SUN_AT[0] * scale, SUN_AT[1] * scale, SUN_AT[2] * scale]}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-radius={5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-extent}
        shadow-camera-right={extent}
        shadow-camera-top={extent}
        shadow-camera-bottom={-extent}
        shadow-camera-near={1}
        shadow-camera-far={SHADOW_FAR * scale}
      />
    </>
  )
}
