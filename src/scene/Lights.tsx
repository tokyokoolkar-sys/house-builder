import { useUI } from '../core/ui'

/** Sky and grass: the fill the user signed off for Orbit, Plan and Elevation, where no underside is seen. */
export const SKY = '#fff2dc'
export const GRASS = '#7f8a62'
/**
 * Walk, indoors: a face looking down (a ceiling, a roof's underside) gets only the ground colour, and grass made every
 * ceiling olive. Plaster in shade instead, so a white ceiling reads light warm grey.
 */
export const INDOOR_GROUND = '#c9bfae'
export const HEMI_INTENSITY = 1.35

// The shadow camera must cover the lot seen along the sun: its half-diagonal is 17 m.
const SHADOW_EXTENT = 19

/** A warm low sun with soft shadows, filled from sky and grass. */
export function Lights() {
  const walking = useUI((s) => s.cameraMode === 'walk')
  return (
    <>
      <hemisphereLight args={[SKY, walking ? INDOOR_GROUND : GRASS, HEMI_INTENSITY]} />
      <directionalLight
        color="#ffd4a0"
        intensity={2.5}
        position={[-17, 17, 11]}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-radius={5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
        shadow-camera-near={1}
        shadow-camera-far={60}
      />
    </>
  )
}
