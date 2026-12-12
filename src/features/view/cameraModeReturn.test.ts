// Review of v14 phase A: leaving a looking mode goes back to the editing camera it was entered from.
import { beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../../core/ui'
import { chooseCameraMode } from './cameraMode'
import { leaveView, toggleView } from './view'

beforeEach(() => {
  if (useUI.getState().viewing) leaveView()
  useUI.setState({ cameraMode: 'orbit' })
})

describe('camera modes and View mode', () => {
  it('leaving Elevation or Walk entered from Plan goes back to Plan', () => {
    chooseCameraMode('plan')
    chooseCameraMode('elevation')
    expect(useUI.getState().viewing).not.toBeNull()
    leaveView()
    expect(useUI.getState()).toMatchObject({ viewing: null, cameraMode: 'plan' })
    chooseCameraMode('orbit')
    chooseCameraMode('walk')
    leaveView()
    expect(useUI.getState().cameraMode).toBe('orbit')
  })

  it('Plan pressed in View mode entered with V from Plan leaves View mode', () => {
    chooseCameraMode('plan')
    toggleView()
    expect(useUI.getState().viewing).not.toBeNull()
    chooseCameraMode('plan')
    expect(useUI.getState()).toMatchObject({ viewing: null, cameraMode: 'plan' })
  })
})
