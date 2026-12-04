// The shadow camera must cover the lot seen along the sun: its half-diagonal is 17 m.
const SHADOW_EXTENT = 19

/** A warm low sun with soft shadows, filled from sky and grass. */
export function Lights() {
  return (
    <>
      <hemisphereLight args={['#fff2dc', '#7f8a62', 1.35]} />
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
