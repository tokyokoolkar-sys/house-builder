// Walk's hint line for a finger (SPEC v20 20c rule 10): it tells the touch stick and the look drag, and how to leave;
// with a mouse it reads as before.
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useLastPointer } from '../core/pointer'
import { useUI } from '../core/ui'
import { useWalk } from '../scene/walk/walkStore'
import { STAND_HINT, STAND_HINT_TOUCH, WALK_HINT_TOUCH, WalkHud } from './WalkHud'

/** A server render reads each store's first state, so the current one is poured into it for the render. */
function html(): string {
  const stores = [useUI, useWalk, useLastPointer] as const
  const restore = stores.map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(<WalkHud />)
  restore.forEach((undo) => undo())
  return markup
}

const walker = { x: 0, z: 0, y: 0, yaw: 0 } as never

beforeEach(() => {
  useUI.setState({ cameraMode: 'walk', viewing: { slice: 'ground', roofs: true, was: {} as never } })
  useWalk.setState({ walker: null, locked: false, dragLook: false, stick: null })
})
afterEach(() => {
  useUI.setState({ cameraMode: 'orbit', viewing: null })
  useWalk.setState({ walker: null })
  useLastPointer.setState({ kind: 'mouse' })
})

describe("Walk's hint", () => {
  it('reads for a finger: tap to stand, then the stick and the look drag', () => {
    useLastPointer.setState({ kind: 'touch' })
    expect(html()).toContain(STAND_HINT_TOUCH)
    useWalk.setState({ walker })
    expect(html()).toContain(WALK_HINT_TOUCH)
    expect(WALK_HINT_TOUCH).toBe('Drag on the left to walk, on the right to look · Esc or the View button to leave')
  })

  it('reads as before for a mouse', () => {
    expect(html()).toContain(STAND_HINT)
    useWalk.setState({ walker })
    expect(html()).toContain('Click to look around · WASD or arrows to walk · Shift to run · Esc to leave')
  })
})
