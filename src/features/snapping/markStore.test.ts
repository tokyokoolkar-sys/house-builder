import { describe, expect, it } from 'vitest'
import { useSnapMark } from './markStore'

describe('useSnapMark', () => {
  it('keeps the same state for the same catch, so the marker does not re-render every frame', () => {
    useSnapMark.getState().show({ at: { x: 1, z: 2 }, mark: 'end', y: 0 })
    const first = useSnapMark.getState().hit
    useSnapMark.getState().show({ at: { x: 1, z: 2 }, mark: 'end', y: 0 })
    expect(useSnapMark.getState().hit).toBe(first)
    useSnapMark.getState().show({ at: { x: 1, z: 2.5 }, mark: 'end', y: 0 })
    expect(useSnapMark.getState().hit).not.toBe(first)
    useSnapMark.getState().show(null)
    expect(useSnapMark.getState().hit).toBeNull()
  })
})
