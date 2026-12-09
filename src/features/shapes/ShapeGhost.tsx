// A see-through stand-in for a shape that is not in the house yet, or not yet where a drag would put it: the shape
// tool's placement ghost, a pushed prism, a slid shape. Pop where it can go, red where it cannot; never picked.
import { useEffect, useMemo } from 'react'
import { MeshBasicMaterial } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { FreeShape } from '../../core/types'
import { shapeLocalGeometry, shapePose } from './geometry'

/** faint, so that what it stands over still shows through it */
const GHOST_OPACITY = 0.35
const noRaycast = () => null
const looks = {
  valid: new MeshBasicMaterial({ color: COLOR_POP, transparent: true, opacity: GHOST_OPACITY, depthWrite: false }),
  invalid: new MeshBasicMaterial({ color: COLOR_INVALID, transparent: true, opacity: INVALID_OPACITY, depthWrite: false }),
}

/** `shape` should stay the same object while it does not change: its solid is built once per object. */
export function ShapeGhost({ shape, invalid = false }: { shape: FreeShape; invalid?: boolean }) {
  // An attached shape stands where its wall puts it.
  const doc = useHouse((s) => s.doc)
  const pose = useMemo(() => shapePose(doc, shape), [doc, shape])
  const solid = useMemo(() => shapeLocalGeometry(shape), [shape])
  useEffect(() => () => solid.dispose(), [solid])
  return (
    <group matrix={pose} matrixAutoUpdate={false}>
      <mesh name="shape-ghost" geometry={solid} material={invalid ? looks.invalid : looks.valid} raycast={noRaycast} renderOrder={9} />
    </group>
  )
}
