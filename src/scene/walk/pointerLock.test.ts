import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { handleKeyDown } from '../../core/keyboard'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { chooseCameraMode } from '../../features/view/cameraMode'
import { escapeFreesPointer, notePointerLock, resetPointerLock, UNLOCK_GRACE_MS } from './pointerLock'

const press = (key: string) =>
  handleKeyDown({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, target: null, preventDefault: () => {} })

beforeEach(() => {
  useHouse.getState().load(emptyDoc())
  useUI.setState({ cameraMode: 'orbit', viewing: null, tool: 'select' })
  resetPointerLock()
})

describe('Esc in Walk (SPEC v14 rule 9)', () => {
  it('only frees the pointer while it is locked', () => {
    chooseCameraMode('walk')
    notePointerLock(true)
    press('Escape')
    expect(useUI.getState().viewing).not.toBeNull()
    expect(useUI.getState().cameraMode).toBe('walk')
  })

  it('is the one that freed the pointer just after the lock was lost', () => {
    chooseCameraMode('walk')
    notePointerLock(true)
    notePointerLock(false)
    press('Escape')
    expect(useUI.getState().cameraMode).toBe('walk')
  })

  it('leaves for the orbit view when it comes later', () => {
    chooseCameraMode('walk')
    notePointerLock(true)
    notePointerLock(false, performance.now() - UNLOCK_GRACE_MS - 50)
    press('Escape')
    expect(useUI.getState().viewing).toBeNull()
    expect(useUI.getState().cameraMode).toBe('orbit')
  })

  it('leaves at once when the pointer was never locked', () => {
    chooseCameraMode('walk')
    press('Escape')
    expect(useUI.getState().cameraMode).toBe('orbit')
  })

  it('does not hold up Esc in Elevation, nor V in Walk', () => {
    chooseCameraMode('elevation')
    notePointerLock(true)
    press('Escape')
    expect(useUI.getState().cameraMode).toBe('orbit')
    chooseCameraMode('walk')
    press('v')
    expect(useUI.getState().cameraMode).toBe('orbit')
  })

  it('counts the grace from when the lock was lost', () => {
    notePointerLock(true, 0)
    expect(escapeFreesPointer(10_000)).toBe(true)
    notePointerLock(false, 1000)
    expect(escapeFreesPointer(1000 + UNLOCK_GRACE_MS)).toBe(true)
    expect(escapeFreesPointer(1001 + UNLOCK_GRACE_MS)).toBe(false)
  })
})
