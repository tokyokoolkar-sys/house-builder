// v57 (SPEC v57 rule 8): what keeps its shape while a group waits: its walls, columns, doors, windows and roofs. All of it is seen through, and
// where its pieces stand against one another their hidden sides would show as darker stripes: so its depth is drawn first, as one mesh, and of
// each place only the front is coloured. It turns red by its materials alone, which builds nothing.
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { BufferGeometry, Mesh, MeshBasicMaterial, type Group, type Material } from 'three'
import { byMaterial, oneSolid, solidsUnder } from './asOne'
import { HELD_ORDER, inLook } from './heldLook'

/** After what the house has of glass, which is seen through it, and before the floors that wait (HeldFloor). */
const DEPTH_ORDER = 0.5
/** A hair further off than what it hides for: its own colour must win there. */
const DEPTH = new MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
const NOTHING = new BufferGeometry()
const noRaycast = () => null

interface HeldStillProps {
  invalid: boolean
  /** in their own finishes (heldLook): the same element for as long as nothing of it is built anew. Never drawn themselves (asOne) */
  children: ReactNode
  /** false while some of the children are still to come: they are put together once */
  whole: boolean
  /** what turns red by itself, and keeps its geometry as it does; built anew only with the children */
  roofs: ReactNode
}

export function HeldStill({ invalid, whole, children, roofs }: HeldStillProps) {
  const pieces = useRef<Group>(null)
  const above = useRef<Group>(null)
  const drawn = useRef<Group>(null)
  const depth = useRef<Mesh>(null)
  // Before the frame is drawn: all of the children are there by then.
  useLayoutEffect(() => {
    if (!whole) return
    const [group, mesh] = [drawn.current!, depth.current!]
    const made = byMaterial(solidsUnder(pieces.current!.children))
    const solid = oneSolid([...made.values()], solidsUnder(above.current!.children))
    mesh.geometry = solid
    const meshes = [...made].map(([material, geometry]) => {
      // All of it is in sight or none: to ask each for a sphere of its own takes longer than it saves.
      geometry.boundingSphere = solid.boundingSphere
      const one = new Mesh(geometry, material)
      Object.assign(one, { name: 'held-still', raycast: noRaycast, renderOrder: HELD_ORDER })
      return one
    })
    // Of none, three.js would say so in the console: a copy of furniture alone has no wall.
    if (meshes.length > 0) group.add(...meshes)
    above.current!.traverse((object) => void (object.renderOrder = HELD_ORDER))
    return () => {
      group.remove(...meshes)
      for (const { geometry } of [mesh, ...meshes]) geometry.dispose()
      mesh.geometry = NOTHING
    }
  }, [children, whole])
  useLayoutEffect(() => {
    const group = drawn.current!
    group.traverse((object) => {
      if (object instanceof Mesh) object.material = inLook(object.material as Material, invalid)
    })
  }, [children, whole, invalid])
  return (
    <>
      <mesh ref={depth} name="still-depth" geometry={NOTHING} material={DEPTH} raycast={noRaycast} renderOrder={DEPTH_ORDER} />
      <group ref={drawn} />
      <group ref={pieces} visible={false}>
        {children}
      </group>
      <group ref={above}>{roofs}</group>
    </>
  )
}
