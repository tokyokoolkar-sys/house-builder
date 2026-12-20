// v23 (SPEC v23 S1, S2): the street round the lot, drawn from the site's context and the lot. It is scenery: never
// picked, never snapped to, not in the doc, and left out of the New sun's shadow fit. Without a context it draws
// nothing, so a house standing alone looks exactly as before.
import { useEffect, useMemo } from 'react'
import { LOT_DEFAULT } from '../../core/constants'
import { lotOf } from '../../core/lot'
import type { Lot, StreetContext } from '../../core/types'
import { useUI } from '../../core/ui'
import { useView } from '../../core/view'
import { UNTRACED } from '../../scene/gi/giSource'
import { BANDS } from '../../scene/groundBands'
import { speckleTexture } from '../../scene/textures'
import { streetContext, type Neighbour } from '../site/street'
import { houseGeometry } from './houses/houseGeometry'
import { previewHouses, previewHousesWanted } from './houses/preview'
import { bandGeometry, groundAround, neighbourGeometry, roadGeometry } from './streetGeometry'

const noRaycast = () => null
const ASPHALT = '#5f5f5c'
const PAVING = '#cfc8bb'
const CLAY = '#d9cfc0'

/** The ground round the lot: the Diorama's bands, one mesh each over the four pieces, its speckles at the lot's scale. */
function Ground({ lot, pieces }: { lot: Lot; pieces: ReturnType<typeof groundAround> }) {
  const maps = useMemo(
    () =>
      BANDS.map((band, i) =>
        speckleTexture({ base: band.base, flecks: band.flecks, count: band.count, fleckSize: i === 0 ? 2.4 : 7, repeat: [1, 1], seed: 11 + i }),
      ),
    [],
  )
  useEffect(() => () => maps.forEach((map) => map.dispose()), [maps])
  const geometries = useMemo(() => {
    return BANDS.map((band, i) => {
      const [u, v] = band.repeat
      const top = -BANDS.slice(0, i).reduce((sum, above) => sum + above.thickness, 0)
      // As the Diorama's: the grass repeats per metre both ways, the soil once (v) up its thickness.
      return bandGeometry(pieces, top, top - band.thickness, [u / LOT_DEFAULT, v / LOT_DEFAULT], i === 0 ? (v * lot.d) / LOT_DEFAULT : v)
    })
  }, [pieces, lot])
  useEffect(() => () => geometries.forEach((geometry) => geometry.dispose()), [geometries])
  return (
    <>
      {geometries.map((geometry, i) => (
        <mesh key={BANDS[i].base} geometry={geometry} receiveShadow raycast={noRaycast}>
          <meshStandardMaterial map={maps[i]} roughness={0.95} />
        </mesh>
      ))}
    </>
  )
}

/**
 * v45 (SPEC v45 P2, dev only): today's neighbours drawn by the house module, in three meshes: the massing (traced by
 * Bounced light), the detail and the glass (neither traced, rule H7).
 */
function ModuleHouses({ neighbours, seed }: { neighbours: readonly Neighbour[]; seed: number }) {
  const geometry = useMemo(() => houseGeometry(previewHouses(neighbours, seed)), [neighbours, seed])
  useEffect(() => () => Object.values(geometry).forEach((g) => g.dispose()), [geometry])
  return (
    <>
      <mesh geometry={geometry.massing} castShadow receiveShadow raycast={noRaycast}>
        <meshStandardMaterial vertexColors roughness={0.88} />
      </mesh>
      <mesh geometry={geometry.detail} castShadow receiveShadow raycast={noRaycast} userData={{ [UNTRACED]: true }}>
        <meshStandardMaterial vertexColors roughness={0.8} />
      </mesh>
      <mesh geometry={geometry.glass} receiveShadow raycast={noRaycast} userData={{ [UNTRACED]: true }}>
        <meshStandardMaterial vertexColors roughness={0.2} metalness={0.1} />
      </mesh>
    </>
  )
}

function Street({ lot, context }: { lot: Lot; context: StreetContext }) {
  // Rebuilt only when the context or the lot changes (SPEC v23 S1): the house's own edits never touch it.
  const street = useMemo(() => streetContext(lot, context), [lot, context])
  const pieces = useMemo(() => groundAround(lot, street.extent), [lot, street])
  const roads = useMemo(() => roadGeometry(street.roads), [street])
  const houses = useMemo(() => neighbourGeometry(street.neighbours), [street])
  useEffect(() => () => {
    roads.carriage.dispose()
    roads.pavement.dispose()
  }, [roads])
  useEffect(() => () => houses.dispose(), [houses])
  // Elevation draws the house alone: the neighbours across the road would stand between it and the camera.
  const elevation = useUI((s) => s.cameraMode === 'elevation')
  return (
    <>
      <Ground lot={lot} pieces={pieces} />
      <mesh geometry={roads.pavement} receiveShadow raycast={noRaycast}>
        <meshStandardMaterial color={PAVING} roughness={0.9} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
      </mesh>
      <mesh geometry={roads.carriage} receiveShadow raycast={noRaycast}>
        <meshStandardMaterial color={ASPHALT} roughness={0.95} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
      </mesh>
      {elevation ? null : previewHousesWanted() ? (
        <ModuleHouses neighbours={street.neighbours} seed={context.seed} />
      ) : (
        <mesh geometry={houses} castShadow receiveShadow raycast={noRaycast}>
          <meshStandardMaterial color={CLAY} roughness={0.9} />
        </mesh>
      )}
    </>
  )
}

export function StreetLayer() {
  const w = useView((v) => lotOf(v).w)
  const d = useView((v) => lotOf(v).d)
  const lot = useMemo(() => ({ w, d }), [w, d])
  const context = useView((v) => v.site?.context)
  if (!context) return null
  return (
    // Scenery: the shadow box and houseBounds leave the street out (scene/sky/sunLight).
    <group userData={{ scenery: true }}>
      <Street lot={lot} context={context} />
    </group>
  )
}
