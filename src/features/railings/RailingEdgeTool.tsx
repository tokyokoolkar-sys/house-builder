// v42 phase 3 (SPEC v42 R6): the Railing tool's Edge mode. The edge of a floor, platform or flat roof nearest the pointer
// on screen is lit where it is drawn; a click puts a railing of the card's kind and height along all of it, linked to it.
import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import { COLOR_POP } from '../../core/constants'
import { useActiveLevel } from '../../core/levels'
import { clickSlop, tapAllowed } from '../../core/pointer'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { Line } from '../../scene/lines/Line'
import { edgeCandidates, nearestEdge, type EdgeCandidate } from './railingEdges'
import { addEdgeRailing } from './railingEdit'

/** The lit edge is drawn this far above its surface, so it never flickers into it. */
const LIFT = 0.02
const noRaycast = () => null
const scratch = new Vector3()

export function RailingEdgeTool() {
  const active = useActiveLevel()
  // Links go to the parts as stored, never a repeat's copy.
  const doc = useHouse((s) => s.doc)
  const candidates = useMemo(() => edgeCandidates(doc, active.id), [doc, active.id])
  const get = useThree((s) => s.get)
  const [lit, setLit] = useState<EdgeCandidate | null>(null)

  /** The edge under the pointer as the canvas last saw it (a click's own position, for a tap with no hover before it). */
  const pick = useRef(() => {
    const { camera, pointer, size } = get()
    const project = (x: number, y: number, z: number) => {
      scratch.set(x, y, z).project(camera)
      return Math.abs(scratch.z) > 1 ? null : { x: ((scratch.x + 1) / 2) * size.width, y: ((1 - scratch.y) / 2) * size.height }
    }
    return nearestEdge(candidatesRef.current, project, { x: ((pointer.x + 1) / 2) * size.width, y: ((1 - pointer.y) / 2) * size.height })
  })
  const candidatesRef = useRef(candidates)
  useLayoutEffect(() => {
    candidatesRef.current = candidates
  }, [candidates])

  useGroundPointer(active.base, {
    onClick: (_point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      const edge = pick.current()
      if (edge) addEdgeRailing(edge.along)
    },
  })

  // Read per frame: moves stop at the HUD and off the lot, and the edge must go dark when the pointer leaves.
  useFrame(() => {
    const next = useUI.getState().pointerWorld !== null ? pick.current() : null
    // The candidates are made once per doc, so the same edge is the same object until the doc changes (an undo moving it).
    setLit((last) => (last === next ? last : next))
  })

  const line = useMemo(() => (lit ? lit.nodes.map((p): [number, number, number] => [p.x, lit.y + LIFT, p.z]) : null), [lit])
  return line ? <Line points={line} color={COLOR_POP} lineWidth={4} raycast={noRaycast} /> : null
}
