import { useEffect, useMemo } from 'react'
import type { Texture } from 'three'
import { LOT_DEFAULT, LOT_DEPTH } from '../core/constants'
import { lotOf } from '../core/lot'
import type { Lot } from '../core/types'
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

/** how far in from the lot's edge the survey pegs stand */
const PEG_INSET = 0.12
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const

const noRaycast = () => null

/** One piece of a band: a box when no sunken floor passes through it, else the box with its holes (v13 rule 16). */
function GroundPieceMesh({ piece, map, lot }: { piece: GroundPiece; map: Texture; lot: Lot }) {
  const holed = useMemo(() => (piece.holes.length === 0 ? null : holedGeometry(piece, { lot })), [piece, lot])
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
      <boxGeometry args={[lot.w, piece.top - piece.bottom, lot.d]} />
      <meshStandardMaterial map={map} roughness={0.95} />
    </mesh>
  )
}

/** v19: the lot as the view has it (the doc's size), one object per size so memos keep. */
function useLot(): Lot {
  const w = useView((v) => lotOf(v).w)
  const d = useView((v) => lotOf(v).d)
  return useMemo(() => ({ w, d }), [w, d])
}

export function Diorama() {
  const lot = useLot()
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
  // v19: the speckles keep their size per metre on any lot; the 24 m lot has the repeats as before.
  useEffect(() => {
    BANDS.forEach((band, i) => {
      const [u, v] = band.repeat
      maps[i].repeat.set((u * lot.w) / LOT_DEFAULT, i === 0 ? (v * lot.d) / LOT_DEFAULT : v)
    })
  }, [maps, lot])

  return (
    // Scenery: the New sun's shadow fits the house without it (scene/sky/SunSky).
    <group userData={{ scenery: true }}>
      {cut
        ? cut.map((pieces, i) =>
            pieces.map((piece) => <GroundPieceMesh key={`${BANDS[i].base}:${piece.top}:${piece.bottom}`} piece={piece} map={maps[i]} lot={lot} />),
          )
        : BANDS.map((band, i) => (
            <mesh key={band.base} position-y={BAND_Y[i]} receiveShadow>
              <boxGeometry args={[lot.w, band.thickness, lot.d]} />
              <meshStandardMaterial map={maps[i]} roughness={0.95} />
            </mesh>
          ))}
      {/* Survey pegs mark the corners of the buildable lot. */}
      {CORNERS.map(([sx, sz]) => (
        <group key={`${sx}${sz}`} position={[sx * (lot.w / 2 - PEG_INSET), 0, sz * (lot.d / 2 - PEG_INSET)]}>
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
  const lot = useLot()
  const map = useMemo(() => radialTexture('rgba(96, 66, 40, 0.34)', 'rgba(96, 66, 40, 0)', 0.35), [])
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-LOT_DEPTH - 2.2} raycast={noRaycast}>
      {/* v19: half again the lot's size and a little more (1.55 × each side), on any lot */}
      <planeGeometry args={[lot.w * 1.55, lot.d * 1.55]} />
      <meshBasicMaterial map={map} transparent depthWrite={false} />
    </mesh>
  )
}
