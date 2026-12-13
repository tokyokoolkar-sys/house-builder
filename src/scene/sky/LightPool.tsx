// v21: the house's fixtures light the New look through one fixed pool of point lights (SPEC v21 L5, L6). Changing how
// many lights a scene has recompiles every material, so the pool is made once with New's lighting and never grows or
// shrinks: a light with no fixture is left at intensity 0, and the nearest shown fixtures take the lights.
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import type { PointLight, Vector3 } from 'three'
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseView } from '../../core/view'
import { fixtureIntensity, LIGHT_COLOR } from '../../features/furniture/lights'
import { assignLights, shownFixtures, type Assignment } from './lightAssign'

/** how many point lights New has for the fixtures, always */
export const LIGHT_POOL = 8
/** the lights are re-ranked at most this often while nothing changes, seconds */
const ASSIGN_INTERVAL = 0.25
/** how far a fixture's light reaches, metres, and how it falls off (physical) */
const LIGHT_DISTANCE = 6
const LIGHT_DECAY = 2

const SLOTS = Array.from({ length: LIGHT_POOL }, (_, i) => i)
const EMPTY: Assignment = SLOTS.map(() => null)

export function LightPool() {
  const lights = useRef<(PointLight | null)[]>([])
  const doc = useHouse((s) => s.doc)
  const activeLevelId = useUI((s) => s.activeLevelId)
  const cutaway = useUI((s) => s.cutaway)
  // Hidden flags are in the doc, so the doc, the active level and the cutaway are all that change what is shown.
  const fixtures = useMemo(() => shownFixtures(houseView(doc), activeLevelId), [doc, activeLevelId])
  const slots = useRef<Assignment>(EMPTY)
  // Seconds since the last ranking; Infinity re-ranks on the next frame.
  const since = useRef(Infinity)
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
    const next = assignLights(fixtures, focus, slots.current, LIGHT_POOL)
    slots.current = next
    const byId = new Map<Id, (typeof fixtures)[number]>(fixtures.map((f) => [f.id, f]))
    for (const i of SLOTS) {
      const light = lights.current[i]
      if (!light) continue
      const fixture = next[i] === null ? undefined : byId.get(next[i])
      if (!fixture) {
        light.intensity = 0
        continue
      }
      light.position.set(fixture.position.x, fixture.position.y, fixture.position.z)
      light.intensity = fixtureIntensity(fixture.kind)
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
      distance={LIGHT_DISTANCE}
      decay={LIGHT_DECAY}
      castShadow={false}
    />
  ))
}
