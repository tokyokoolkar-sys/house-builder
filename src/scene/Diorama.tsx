import { useMemo } from 'react'
import { LOT_DEPTH, LOT_HALF, LOT_SIZE } from '../core/constants'
import { radialTexture, speckleTexture } from './textures'

// Top to bottom; the thicknesses add up to LOT_DEPTH.
const BANDS = [
  { thickness: 0.22, base: '#92a866', flecks: ['#a9bd78', '#7e9455', '#bcc884'], count: 9000, repeat: [4, 4] },
  { thickness: 0.28, base: '#a9744d', flecks: ['#c0905f', '#8d5d3d'], count: 1400, repeat: [8, 1] },
  { thickness: 0.34, base: '#8a5a3c', flecks: ['#a77552', '#6f452e', '#c19a74'], count: 900, repeat: [8, 1] },
  { thickness: LOT_DEPTH - 0.84, base: '#6b442f', flecks: ['#83563b', '#54321f'], count: 1200, repeat: [8, 1] },
] as const

/** centre height of each band, from the grass at y = 0 downwards */
const BAND_Y = BANDS.map(
  (band, i) => -BANDS.slice(0, i).reduce((sum, above) => sum + above.thickness, 0) - band.thickness / 2,
)

const PEG_INSET = LOT_HALF - 0.12
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const

const noRaycast = () => null

export function Diorama() {
  const maps = useMemo(
    () =>
      BANDS.map((band, i) =>
        speckleTexture({
          base: band.base,
          flecks: band.flecks,
          count: band.count,
          fleckSize: i === 0 ? 2.4 : 7,
          repeat: [...band.repeat],
          seed: 11 + i,
        }),
      ),
    [],
  )

  return (
    <group>
      {BANDS.map((band, i) => (
        <mesh key={band.base} position-y={BAND_Y[i]} receiveShadow>
          <boxGeometry args={[LOT_SIZE, band.thickness, LOT_SIZE]} />
          <meshStandardMaterial map={maps[i]} roughness={0.95} />
        </mesh>
      ))}
      {/* Survey pegs mark the corners of the buildable lot. */}
      {CORNERS.map(([sx, sz]) => (
        <group key={`${sx}${sz}`} position={[sx * PEG_INSET, 0, sz * PEG_INSET]}>
          <mesh position-y={0.25} castShadow receiveShadow>
            <cylinderGeometry args={[0.06, 0.07, 0.5, 8]} />
            <meshStandardMaterial color="#e8d9bb" roughness={0.8} />
          </mesh>
          <mesh position-y={0.53} castShadow>
            <sphereGeometry args={[0.09, 10, 8]} />
            <meshStandardMaterial color="#f6eedc" roughness={0.6} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** The soft patch under the floating block. Scenery: never hit by rays. */
export function FloatShadow() {
  const map = useMemo(() => radialTexture('rgba(96, 66, 40, 0.34)', 'rgba(96, 66, 40, 0)', 0.35), [])
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-LOT_DEPTH - 2.2} raycast={noRaycast}>
      <planeGeometry args={[LOT_SIZE * 1.55, LOT_SIZE * 1.55]} />
      <meshBasicMaterial map={map} transparent depthWrite={false} />
    </mesh>
  )
}
