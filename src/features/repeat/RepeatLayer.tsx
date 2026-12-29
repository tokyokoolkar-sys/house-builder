// A repeat's column and solid shape copies, drawn instanced: one InstancedMesh per member per repeat, in its member's
// geometry and material (SPEC v12 rule 2). Picked, they answer as their member (core/pick), so a click selects the
// repeat and the brush paints the member. And the selected repeat's pull arrow, which sets its count (rule 3).
import type { ThreeEvent } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { InstancedMesh, Matrix4 } from 'three'
import { extractGroup } from '../../core/group'
import { clipCentre } from '../../core/groupActions'
import { bottomOf, levelBase, useLevelPlace } from '../../core/levels'
import { pickData } from '../../core/pick'
import { REPEAT_COUNT_MAX } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Column, FreeShape, HouseDoc, Id, Repeat, Step3, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { virtualId } from '../../core/virtual'
import { isHidden } from '../../core/visibility'
import { ArrowHandle, HANDLE_GAP_PX } from '../../scene/ArrowHandle'
import { commonReach, useHandled } from '../../scene/handled'
import { ColumnGeometry } from '../columns/ColumnMeshes'
import { visibleHeight } from '../columns/columnRules'
import { surfaceMaterial } from '../finishes/materials'
import { shapeLocalGeometry, shapePose, solidOf, type ShapeSolid } from '../shapes/geometry'
import { pointAt, tangentAt, arcLength } from '../walls/arc'
import { wallMaterial } from '../walls/materials'
import { editRepeat } from './actions'
import { cellStep, countLimit, stepLength } from './caps'
import { instancedCopies } from './expand'
import { isOpeningRepeat } from './members'
import { JoinCopies } from '../shapes/join/JoinCopies'
import { displayGeometry } from '../shapes/join/solidDraw'
import { useUnionedCopies } from '../shapes/join/unionedCopies'
import { recordsOf } from '../../core/collections'
import { clickSlop } from '../../core/pointer'

const noRaycast = () => null
const matrix = new Matrix4()
const moveBy = new Matrix4()

interface CopiesProps {
  repeatId: Id
  steps: Step3[]
  /** the first copy's (i, j), for the pick tag's id */
  first: [number, number]
}

/** Selecting tools only; a click selects the repeat. */
function useCopyEvents(repeatId: Id, levelId: Id) {
  const place = useLevelPlace(levelId)
  const tool = useUI((s) => s.tool)
  const live = (tool === 'select' || tool === 'paint') && place.relation !== 'above'
  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > clickSlop()) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'repeat', id: repeatId })
  }
  return { place, raycast: live ? InstancedMesh.prototype.raycast : noRaycast, onClick: tool === 'select' && live ? select : undefined }
}

/** Puts each copy's matrix in, from the member's own and a step; again for the new mesh when the copies come back into the picture. */
function placeCopies(instanced: InstancedMesh | null, own: Matrix4, steps: Step3[]): void {
  if (!instanced) return
  steps.forEach((step, k) => instanced.setMatrixAt(k, matrix.multiplyMatrices(moveBy.makeTranslation(step.x, step.y, step.z), own)))
  instanced.instanceMatrix.needsUpdate = true
  // A ray tests the copies' bounds, which change with them.
  instanced.computeBoundingSphere()
  instanced.computeBoundingBox()
}

function ColumnCopies({ repeatId, steps, first, column }: CopiesProps & { column: Column }) {
  const mesh = useRef<InstancedMesh>(null)
  const cutaway = useUI((s) => s.cutaway)
  const { place, raycast, onClick } = useCopyEvents(repeatId, column.levelId)
  const height = visibleHeight(column.height, cutaway, place.relation === 'active')
  // v13: from where the member stands (a platform); an Up step adds to it.
  const bottom = place.base + bottomOf(column)
  const own = useMemo(() => new Matrix4().makeTranslation(column.at.x, bottom + height / 2, column.at.z), [column.at.x, column.at.z, bottom, height])
  const above = place.relation === 'above'
  useLayoutEffect(() => placeCopies(mesh.current, own, steps), [own, steps, above])
  if (above) return null
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, steps.length]}
      material={surfaceMaterial('trim', column.finish)}
      castShadow
      receiveShadow
      raycast={raycast}
      userData={pickData({ selection: { kind: 'column', id: virtualId(repeatId, ...first, column.id) }, part: 'body' })}
      onClick={onClick}
    >
      <ColumnGeometry section={column.section} width={column.width} height={height} />
    </instancedMesh>
  )
}

function ShapeCopies({ repeatId, steps, first, shape, doc }: CopiesProps & { shape: FreeShape; doc: HouseDoc }) {
  const mesh = useRef<InstancedMesh>(null)
  const { place, raycast, onClick } = useCopyEvents(repeatId, shape.levelId)
  // Everything the solid is built from: a move or a turn leaves it, so the solid is not built again for them.
  const key = JSON.stringify(solidOf(shape))
  const geometry = useMemo(() => displayGeometry(shapeLocalGeometry(JSON.parse(key) as ShapeSolid)), [key])
  useLayoutEffect(() => () => geometry.dispose(), [geometry])
  // An attached shape follows its wall, and every shape its level's base: the pose is read from the whole doc.
  const own = useMemo(() => shapePose(doc, shape), [doc, shape])
  const above = place.relation === 'above'
  useLayoutEffect(() => placeCopies(mesh.current, own, steps), [own, steps, above])
  if (above) return null
  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, undefined, steps.length]}
      material={wallMaterial(shape.finish)}
      castShadow
      receiveShadow
      raycast={raycast}
      userData={pickData({ selection: { kind: 'shape', id: virtualId(repeatId, ...first, shape.id) }, part: 'body' })}
      onClick={onClick}
    />
  )
}

/** Where the pull arrow stands and points: at the last copy along the first direction. */
function pullLine(doc: HouseDoc, repeat: Repeat): { at: Step3; direction: Step3 } | null {
  const last = cellStep(repeat, repeat.count - 1, 0)
  if (isOpeningRepeat(repeat)) {
    const opening = doc.openings[repeat.members[0].id]
    const wall = opening && doc.walls[opening.wallId]
    if (!wall) return null
    const along = Math.min(arcLength(wall), Math.max(0, opening.offset + (repeat.count - 1) * stepLength(repeat.along)))
    const p: Vec2 = pointAt(wall, along)
    const t = tangentAt(wall, along)
    return { at: { x: p.x, y: levelBase(doc, wall.levelId) + opening.sill + opening.height + 0.3, z: p.z }, direction: { x: t.x, y: 0, z: t.z } }
  }
  const member = repeat.members.find(({ kind, id }) => kind !== 'opening' && recordsOf(doc, kind)[id])
  if (!member) return null
  const levelId = (recordsOf(doc, member.kind) as Record<Id, { levelId: Id }>)[member.id].levelId
  const centre = clipCentre(extractGroup(doc, [{ kind: 'repeat', id: repeat.id }]).clip)
  return {
    at: { x: centre.x + last.x, y: levelBase(doc, levelId) + 1 + last.y, z: centre.z + last.z },
    direction: repeat.along,
  }
}

/**
 * The selected repeat's arrow: dragging sets the count, a whole number of copies, at least 1; one commit on release. v57 (SPEC v57
 * rule 26): of several it stands on the last, and all get or lose as many.
 */
function PullArrow({ repeats }: { repeats: readonly Repeat[] }) {
  const repeat = repeats[repeats.length - 1]
  const doc = useHouse((s) => s.doc)
  const line = useMemo(() => pullLine(doc, repeat), [doc, repeat])
  const spacing = stepLength(repeat.along)
  if (!line || spacing === 0) return null
  const ids = repeats.map(({ id }) => id)
  /** Why the first of them that can have no more has none, with the counts as they would be. */
  const tooMany = (n: number) => {
    const counted = repeats.map((one) => ({ ...one, count: one.count + n - repeat.count }))
    const house = { ...doc, repeats: { ...doc.repeats, ...Object.fromEntries(counted.map((one) => [one.id, one])) } }
    return counted.map((one) => ({ one, ...countLimit(house, one, 'count') })).find(({ one, max }) => one.count > max)?.why ?? null
  }
  return (
    <ArrowHandle
      name="repeat-count"
      at={line.at}
      direction={line.direction}
      gapPx={HANDLE_GAP_PX}
      value={repeat.count}
      rule={{ ...commonReach(repeats.map(({ count }) => ({ value: count, min: 1, max: REPEAT_COUNT_MAX }))), step: 1, fineStep: 1 }}
      valueAt={(along, start) => start + along / spacing}
      format={(n) => (n === 1 ? '1 in all' : `${n} in all`)}
      onDrag={tooMany}
      onEnd={(n) => {
        if (n !== null) editRepeat(ids, (own) => ({ count: own.count + n - repeat.count }))
      }}
      label="Change repeat count"
      number={{
        word: 'Copies',
        rule: { min: 1, max: REPEAT_COUNT_MAX, step: 1 },
        ...(repeats.length > 1 ? { several: true, onType: (n: number) => editRepeat(ids, { count: n }) } : {}),
      }}
    />
  )
}

/** Mounted under the select tool, in build mode, for the selected repeats. */
function SelectedRepeat() {
  const ids = useHandled('repeat')
  const stored = useHouse((s) => s.doc.repeats)
  const repeats = useMemo(() => ids.flatMap((id) => stored[id] ?? []), [ids, stored])
  const viewing = useUI((s) => s.viewing !== null)
  // v14: a hidden repeat shows no arrow either.
  return repeats.length > 0 && repeats.every(({ hidden }) => !hidden) && !viewing ? <PullArrow key={repeats[repeats.length - 1].id} repeats={repeats} /> : null
}

export function RepeatLayer() {
  const doc = useHouse((s) => s.doc)
  const tool = useUI((s) => s.tool)
  const copies = useMemo(() => Object.values(doc.repeats).map((repeat) => ({ repeat, ...instancedCopies(doc, repeat) })), [doc])
  // v16 rule 17: a member whose copies are drawn as unions (JoinCopies) has no copies of its own here.
  const unioned = useUnionedCopies(doc)
  return (
    <>
      {copies.flatMap(({ repeat, steps, cells, columns, columnCopies, shapes }) => {
        if (steps.length === 0) return []
        const shared = { repeatId: repeat.id, steps, first: cells[0] }
        // Keyed by the number of copies: an InstancedMesh holds as many as it was made with.
        return [
          // v13: each column with its own copies, those that cannot go up left out.
          ...columns.flatMap((column, k) => {
            const own = columnCopies[k]
            // v14: copies of a hidden member (or of a hidden repeat) are not drawn.
            if (own.steps.length === 0 || isHidden(doc, 'column', column)) return []
            return [<ColumnCopies key={`${repeat.id}/${column.id}/${own.steps.length}`} repeatId={repeat.id} steps={own.steps} first={own.cells[0]} column={column} />]
          }),
          ...shapes.filter((shape) => !isHidden(doc, 'shape', shape) && !unioned.has(`${repeat.id}/${shape.id}`)).map((shape) => <ShapeCopies key={`${repeat.id}/${shape.id}/${steps.length}`} {...shared} shape={shape} doc={doc} />),
        ]
      })}
      <JoinCopies />
      {tool === 'select' ? <SelectedRepeat /> : null}
    </>
  )
}
