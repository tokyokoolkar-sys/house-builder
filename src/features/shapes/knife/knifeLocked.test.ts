// The knife on a locked wall (SPEC v14 rule 14): a click does nothing and says Locked; an unlocked wall still opens an outline.
import { Ray, Vector3 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../../core/store'
import { useUI } from '../../../core/ui'
import { setLocked } from '../../../core/visibility'
import { docWith } from '../../walls/testDocs'
import { wallHit } from '../../walls/wallMath'
import { knifeClick, resetKnife, useKnife } from './knifeStore'

/** A click on the face of wall `a` (along z = 0, from x 0 to 4), 1 m up. */
const clickOn = (wallId: string) => {
  const wall = useHouse.getState().doc.walls[wallId]
  return { hit: wallHit(wall, { x: 2, y: 1, z: 0 }), ray: new Ray(new Vector3(2, 1, 5), new Vector3(0, 0, -1)) }
}

beforeEach(() => {
  useHouse.getState().load(docWith({ a: [0, 0, 4, 0], b: [0, 4, 4, 4] }))
  useUI.setState({ tool: 'shape', selection: null, selected: [], toasts: [], activeLevelId: 'ground' })
  resetKnife()
})

describe('the knife on a locked wall', () => {
  it('does nothing and toasts Locked', () => {
    setLocked([{ kind: 'wall', id: 'a' }], true)
    knifeClick(clickOn('a'))
    expect(useKnife.getState().outline).toBeNull()
    expect(JSON.stringify(useUI.getState().toasts)).toContain('Locked')
  })

  it('still starts an outline on an unlocked wall', () => {
    setLocked([{ kind: 'wall', id: 'b' }], true)
    knifeClick(clickOn('a'))
    expect(useKnife.getState().outline).not.toBeNull()
    expect(JSON.stringify(useUI.getState().toasts)).not.toContain('Locked')
  })
})
