// v57 (SPEC v57 rule 8): a free shape that waits to be placed, drawn as itself: one that adds in its finish, one that cuts as the dark of its hole.
import { useEffect, useMemo } from 'react'
import { EdgesGeometry, type BufferGeometry } from 'three'
import { useHouse } from '../../core/store'
import type { FreeShape } from '../../core/types'
import { heldShape, REFUSED_PLANT } from '../../scene/group/heldLook'
import { CUT_BODY, CUT_EDGE_ANGLE_DEG, CUT_EDGES, CUT_WAITS } from './cutLook'
import { shapeLocalGeometry, shapePose } from './geometry'
import { displayGeometry } from './join/solidDraw'

const noRaycast = () => null

interface WaitingSolidProps {
  shape: Pick<FreeShape, 'mode' | 'finish'>
  /** its solid (shapeLocalGeometry), which its owner disposes of */
  solid: BufferGeometry
  invalid: boolean
  /** what it cuts shows its hole already, so its body need not */
  open?: boolean
}

/** In its own frame: its parent has its pose. */
export function WaitingSolid({ shape: { mode, finish }, solid, invalid, open = false }: WaitingSolidProps) {
  const cut = mode === 'cut'
  const drawn = useMemo(() => (cut ? null : displayGeometry(solid)), [cut, solid])
  const edges = useMemo(() => (cut ? new EdgesGeometry(solid, CUT_EDGE_ANGLE_DEG) : null), [cut, solid])
  useEffect(() => () => drawn?.dispose(), [drawn])
  useEffect(() => () => edges?.dispose(), [edges])
  const body = open ? CUT_BODY : CUT_WAITS
  return (
    <>
      <mesh name="shape-ghost" geometry={drawn ?? solid} material={!cut ? heldShape(finish, invalid) : invalid ? REFUSED_PLANT : body} raycast={noRaycast} renderOrder={9} />
      {edges ? <lineSegments geometry={edges} material={CUT_EDGES} raycast={noRaycast} renderOrder={10} /> : null}
    </>
  )
}

/** `shape` should stay the same object while it does not change: its solid is built once per object. */
export function WaitingShape({ shape, invalid = false, open }: { shape: FreeShape; invalid?: boolean; open?: boolean }) {
  // An attached shape stands where its wall puts it.
  const doc = useHouse((s) => s.doc)
  const pose = useMemo(() => shapePose(doc, shape), [doc, shape])
  const solid = useMemo(() => shapeLocalGeometry(shape), [shape])
  useEffect(() => () => solid.dispose(), [solid])
  return (
    <group matrix={pose} matrixAutoUpdate={false}>
      <WaitingSolid shape={shape} solid={solid} invalid={invalid} open={open} />
    </group>
  )
}
