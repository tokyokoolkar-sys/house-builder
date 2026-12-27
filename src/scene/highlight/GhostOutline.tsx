// The light line round what a tool holds under the pointer (SPEC v55 rule 21): it wears its own colours, so the line says that it
// is not placed yet. The outline of the selected draws it (OutlineSelection).
import { useEffect, useRef, type ReactNode } from 'react'
import { Mesh, type Group } from 'three'
import { useGhostMeshes } from './ghostMeshes'

const NONE: readonly Mesh[] = []

/** `off`: no line, for what is red; what is inside stays as it is. */
export function GhostOutline({ off = false, children }: { off?: boolean; children: ReactNode }) {
  const group = useRef<Group>(null)
  // After every render: the parts change with each move of the pointer, and they are mounted before this runs.
  useEffect(() => {
    const meshes: Mesh[] = []
    if (!off) group.current?.traverse((object) => void (object instanceof Mesh && meshes.push(object)))
    const { meshes: before } = useGhostMeshes.getState()
    if (meshes.length !== before.length || meshes.some((mesh, i) => mesh !== before[i])) useGhostMeshes.setState({ meshes })
  })
  useEffect(() => () => useGhostMeshes.setState({ meshes: NONE }), [])
  return <group ref={group}>{children}</group>
}
