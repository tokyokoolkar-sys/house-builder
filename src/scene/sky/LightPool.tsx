// v21: the house's fixtures light the New look through one fixed pool of point lights (SPEC v21 L5, L6); v51: at night
// the rooms without one too (roomLights.ts). Changing how
// many lights a scene has recompiles every material, so the pool is made once with New's lighting and never grows or
// shrinks: a light with no fixture is left at intensity 0, and the nearest shown fixtures take the lights.
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import type { PointLight, Vector3 } from 'three'
import { useHouse } from '../../core/store'
import { useSkyNow } from '../../core/sunSettings'
import type { Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseView } from '../../core/view'
import { LIGHT_COLOR } from '../../features/furniture/lights'
import { assignLights, LAMP_REACH, shownFixtures, type Assignment, type Fixture } from './lightAssign'
import { lampShare } from './nightLight'
import { roomLights } from './roomLights'

/** how many point lights New has for the fixtures, always */
export const LIGHT_POOL = 8
/** the lights are re-ranked at most this often while nothing changes, seconds */
const ASSIGN_INTERVAL = 0.25
/** a light falls off as a real one does */
const LIGHT_DECAY = 2
/**
 * v29: the userData key LightPool sets on each pool light at every ranking: true when the ranking moved it from one
 * fixture to another only because the view moved (the shown fixtures are the ones the last ranking had), false
 * otherwise. The bounced light (DDGI) takes such a move as a slow change, not as a lamp switched on or off: walking
 * through a house with more than LIGHT_POOL fixtures swaps lights at the pool's far edge every second or so.
 */
export const REASSIGNED_BY_VIEW = 'reassignedByView'

const SLOTS = Array.from({ length: LIGHT_POOL }, (_, i) => i)
const EMPTY: Assignment = SLOTS.map(() => null)

export function LightPool() {
  const lights = useRef<(PointLight | null)[]>([])
  const doc = useHouse((s) => s.doc)
  const activeLevelId = useUI((s) => s.activeLevelId)
  const cutaway = useUI((s) => s.cutaway)
  // Hidden flags are in the doc, so the doc, the active level and the cutaway are all that change what is shown.
  const lamps = useMemo(() => shownFixtures(houseView(doc), activeLevelId), [doc, activeLevelId])
  const dusk = lampShare(useSkyNow(doc.site).elevation)
  const dark = dusk > 0
  const rooms = useMemo(() => (dark ? roomLights(houseView(doc), activeLevelId, lamps) : []), [doc, activeLevelId, lamps, dark])
  // They come up with the dusk; the lamps are always lit.
  const fixtures = useMemo(() => (rooms.length === 0 ? lamps : [...lamps, ...rooms.map((room) => ({ ...room, candela: room.candela * dusk }))]), [lamps, rooms, dusk])
  const slots = useRef<Assignment>(EMPTY)
  // Seconds since the last ranking; Infinity re-ranks on the next frame.
  const since = useRef(Infinity)
  // The fixtures the last ranking had: the same ones again means only the focus can have moved a light.
  const ranked = useRef<readonly Fixture[] | null>(null)
  useEffect(() => {
    since.current = Infinity
  }, [fixtures, cutaway])

  useFrame((state, delta) => {
    since.current += delta
    if (since.current < ASSIGN_INTERVAL) return
    since.current = 0
    // The walker's eyes in Walk (the camera is there), else the orbit's centre.
    const target = (state.controls as unknown as { target?: Vector3 } | null)?.target
    const focus = useUI.getState().cameraMode === 'walk' || !target ? state.camera.position : target
    const previous = slots.current
    const next = assignLights(fixtures, focus, previous, LIGHT_POOL)
    const byView = ranked.current === fixtures
    ranked.current = fixtures
    slots.current = next
    const byId = new Map<Id, (typeof fixtures)[number]>(fixtures.map((f) => [f.id, f]))
    for (const i of SLOTS) {
      const light = lights.current[i]
      if (!light) continue
      light.userData[REASSIGNED_BY_VIEW] = byView && previous[i] !== null && next[i] !== null && previous[i] !== next[i]
      const fixture = next[i] === null ? undefined : byId.get(next[i])
      if (!fixture) {
        light.intensity = 0
        continue
      }
      light.position.set(fixture.position.x, fixture.position.y, fixture.position.z)
      light.intensity = fixture.candela
      light.distance = fixture.reach
    }
  })

  return SLOTS.map((i) => (
    <pointLight
      key={i}
      ref={(light) => {
        lights.current[i] = light
      }}
      color={LIGHT_COLOR}
      intensity={0}
      distance={LAMP_REACH}
      decay={LIGHT_DECAY}
      castShadow={false}
    />
  ))
}
