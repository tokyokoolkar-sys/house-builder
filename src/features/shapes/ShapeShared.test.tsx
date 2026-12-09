// The shapes in the scene as the other tools meet them (SPEC v10 Q21): which tools they answer, by level,
// and the ghost a duplicate or a group drag shows.
import { act } from 'react'
import { Mesh, Vector3 } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { extractGroup } from '../../core/group'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { GroupGhost } from '../../scene/GroupGhost'
import { isMesh, mountScene, worldBox, type Rig } from '../walls/testRig'
import { ShapeMeshes } from './ShapeMeshes'
import { newShape } from './shapeRules'

let rig: Rig

afterEach(async () => {
  await rig?.unmount()
  groundSubscribers.clear()
})

/** A solid on the ground and one on the level above. */
function house() {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 3 })
  doc.shapes.low = newShape('low', 'ground', 'box', 'solid', { x: 2, z: 0 })
  doc.shapes.high = newShape('high', 'up', 'box', 'solid', { x: -2, z: 0 })
  useHouse.getState().load(doc)
  return doc
}

/** Whether the pointer's ray can hit each drawn shape. */
const answering = () =>
  Object.fromEntries(
    rig.find(isMesh).flatMap((mesh) => {
      const tag = pickOf(mesh)
      return tag && 'selection' in tag ? [[tag.selection.id, mesh.raycast === Mesh.prototype.raycast]] : []
    }),
  )

describe('a shape of a level below', () => {
  it.each<[ToolId, boolean]>([
    ['select', true],
    ['paint', true],
    ['wall', false],
    ['column', false],
  ])('answers the %s tool: %s', async (tool, answers) => {
    house()
    useUI.setState({ tool: 'select', activeLevelId: 'up', selection: null, selected: [], viewing: null })
    rig = await mountScene(<ShapeMeshes />)
    await act(async () => useUI.getState().setTool(tool))
    expect(answering().low).toBe(answers)
  })

  it('shows, while one above the active level is hidden', async () => {
    house()
    useUI.setState({ tool: 'select', activeLevelId: 'ground', selection: null, selected: [], viewing: null })
    rig = await mountScene(<ShapeMeshes />)
    expect(Object.keys(answering())).toEqual(['low'])
  })
})

describe('the group ghost', () => {
  it('shows each shape’s own solid where it would land, and takes no pointer', async () => {
    const doc = house()
    const { clip } = extractGroup(doc, [{ kind: 'shape', id: 'high' }])
    rig = await mountScene(<GroupGhost clip={clip} placement={{ centre: { x: 0, z: 0 }, offset: { x: 1, z: 4 } }} invalid={false} />)
    const [ghost] = rig.find(isMesh).filter((mesh) => mesh.renderOrder === 5)
    const box = worldBox(ghost)
    // Level 1 stands 3.2 m up.
    expect(box.getCenter(new Vector3()).toArray()).toEqual([-1, expect.closeTo(3.7, 5), 4])
    expect(box.getSize(new Vector3()).toArray()).toEqual([1, expect.closeTo(1, 5), 1])
    const hits: unknown[] = []
    ghost.raycast(null as never, hits as never)
    expect(hits).toEqual([])
  })
})
