// The light line round what a tool holds under the pointer (SPEC v55 rule 21): it wears its own colours, so the line says that it
// is not placed yet. The outline of the selected draws it (OutlineSelection). One inside another leaves it to the outer one, which
// goes round all that is held.
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { Mesh, type Group } from 'three'
import { useGhostMeshes } from './ghostMeshes'

const NONE: readonly Mesh[] = []

const Outlined = createContext(false)

export function GhostOutline({ children }: { children: ReactNode }) {
  return useContext(Outlined) ? children : <Outline>{children}</Outline>
}

function Outline({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null)
  // After every render: the parts change with each move of the pointer, and they are mounted before this runs.
  useEffect(() => {
    const meshes: Mesh[] = []
    group.current?.traverse((object) => void (object instanceof Mesh && meshes.push(object)))
    const { meshes: before } = useGhostMeshes.getState()
    if (meshes.length !== before.length || meshes.some((mesh, i) => mesh !== before[i])) useGhostMeshes.setState({ meshes })
  })
  useEffect(() => () => useGhostMeshes.setState({ meshes: NONE }), [])
  return (
    <group ref={group}>
      <Outlined value={true}>{children}</Outlined>
    </group>
  )
}
