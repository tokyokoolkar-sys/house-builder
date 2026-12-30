import { describe, expect, it } from 'vitest'
import { ROOF_PITCH_DEFAULT } from '../../core/constants'
import { useUI } from '../../core/ui'
import { newRoof } from './room'
import { toolChoices } from './toolChoices'

describe('what the roof tool gives a new roof', () => {
  const outline = { nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }], bulges: [0, 0, 0, 0] }

  it('puts the tool\'s overhang on every edge and its two pitches on the two slopes', () => {
    useUI.getState().setRoofSettings({ overhang: 0.6 })
    useUI.getState().setRoofPitchDeg(40)
    useUI.getState().setRoofPitchDegB(25)
    const roof = newRoof('r', outline, { ...toolChoices(), style: 'gable' })
    expect(roof.overhangs).toEqual([0.6, 0.6, 0.6, 0.6])
    expect([roof.pitchDeg, roof.pitchDegB]).toEqual([40, 25])
  })

  it('gives a cone one pitch', () => {
    useUI.getState().setRoofPitchDeg(40)
    useUI.getState().setRoofPitchDegB(25)
    expect(newRoof('r', outline, { ...toolChoices(), style: 'cone' }).pitchDegB).toBe(40)
  })

  it('turning the ridge brings slope B back level with slope A', () => {
    useUI.setState({ roofPitchDeg: ROOF_PITCH_DEFAULT, roofPitchDegB: 20 })
    useUI.getState().toggleRoofRidge()
    expect(useUI.getState().roofPitchDegB).toBe(ROOF_PITCH_DEFAULT)
  })
})
