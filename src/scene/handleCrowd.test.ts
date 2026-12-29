// Handles that stand close together: which are left out (SPEC v55 rule 32).
import { Object3D, OrthographicCamera } from 'three'
import { describe, expect, it } from 'vitest'
import { ALWAYS, HandleCrowd } from './handleCrowd'

/** A 200 px square screen where one unit is one pixel. */
const camera = new OrthographicCamera(-100, 100, 100, -100, 0.1, 100)
camera.position.z = 10
camera.updateMatrixWorld()

/** A crowd of handles [name, rank, x, held?], and who is shown after a frame. */
function shown(handles: [string, number, number, boolean?][]): string[] {
  const crowd = new HandleCrowd()
  const groups = handles.map(([name, rank, x, held = false]) => {
    const group = new Object3D()
    const hit = new Object3D()
    group.name = name
    group.position.x = x
    group.add(hit)
    crowd.add({ rank, group, hit, held, x: 0, y: 0 })
    return group
  })
  crowd.thin(camera, 200, 200)
  return groups.filter((group) => group.visible).map((group) => group.name)
}

describe('HandleCrowd', () => {
  it('leaves out the lower in rank of two nearer than 40 px, whichever came first', () => {
    expect(shown([['climb', 0, 0], ['bend', 2, 39]])).toEqual(['bend'])
    expect(shown([['bend', 2, 39], ['climb', 0, 0]])).toEqual(['bend'])
    expect(shown([['climb', 0, 0], ['bend', 2, 41]])).toEqual(['climb', 'bend'])
  })

  it('one left out takes no room from the next', () => {
    expect(shown([['swing', 4, 0], ['landing', 3, 30], ['width', 1, 60]])).toEqual(['swing', 'width'])
  })

  it('those that never wait stand close together, take the room of the rest, and go while another is held', () => {
    expect(shown([['height', ALWAYS, 0], ['end', 4, 10], ['thickness', ALWAYS, 20]])).toEqual(['height', 'thickness'])
    expect(shown([['height', ALWAYS, 0], ['end', 4, 10, true]])).toEqual(['end'])
  })

  it('while one is held it stays, and the others go', () => {
    expect(shown([['swing', 4, 0], ['climb', 0, 10, true], ['bend', 2, 90]])).toEqual(['climb'])
  })
})
