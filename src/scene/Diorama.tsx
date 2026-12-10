import { useEffect, useMemo } from 'react'
import type { Texture } from 'three'
import { LOT_DEPTH, LOT_HALF, LOT_SIZE } from '../core/constants'
import { groundPieces, holedGeometry, pitsOf, type GroundPiece, type Pit } from '../features/floors/groundPits'
import { useView } from '../core/view'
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

/** One piece of a band: a box when no sunken floor passes through it, else the box with its holes (v13 rule 16). */
function GroundPieceMesh({ piece, map }: { piece: GroundPiece; map: Texture }) {
  const holed = useMemo(() => (piece.holes.length === 0 ? null : holedGeometry(piece)), [piece])
  useEffect(() => () => holed?.dispose(), [holed])
  if (holed) {
    return (
      <mesh geometry={holed} receiveShadow>
        <meshStandardMaterial map={map} roughness={0.95} />
      </mesh>
    )
  }
  return (
    <mesh position-y={(piece.top + piece.bottom) / 2} receiveShadow>
      <boxGeometry args={[LOT_SIZE, piece.top - piece.bottom, LOT_SIZE]} />
      <meshStandardMaterial map={map} roughness={0.95} />
    </mesh>
  )
}

export function Diorama() {
  // The sunken floors' holes, as a value: a house with none draws its bands whole, as before v13.
  const pitKey = useView((v) => JSON.stringify(pitsOf(v)))
  const pits = useMemo(() => JSON.parse(pitKey) as Pit[], [pitKey])
  // Each band cut where the pits reach down, with the holes in each piece (empty when there are no pits).
  const cut = useMemo(
    () =>
      pits.length === 0
        ? null
        : BANDS.map((band, i) => {
            const top = -BANDS.slice(0, i).reduce((sum, above) => sum + above.thickness, 0)
            return groundPieces(top, top - band.thickness, pits)
          }),
    [pits],
  )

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
      {cut
        ? cut.map((pieces, i) =>
            pieces.map((piece) => <GroundPieceMesh key={`${BANDS[i].base}:${piece.top}:${piece.bottom}`} piece={piece} map={maps[i]} />),
          )
        : BANDS.map((band, i) => (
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
