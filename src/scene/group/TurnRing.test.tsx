// The turning ring's two lines: a white one and a dark one behind it that can be seen at any width (v57).
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountScene, type Rig } from '../../features/walls/testRig'
import { COLOR_POP, HANDLE_COLOR } from '../../core/constants'
import { HANDLE_RIM_COLOR } from '../handleLook'
import { TurnRing } from './TurnRing'

const lines: { color: string; lineWidth: number; renderOrder: number; opacity?: number }[] = []
vi.mock('../lines/Line', () => ({
  Line: (props: (typeof lines)[number]): ReactNode => {
    lines.push(props)
    return null
  },
}))
vi.mock('../HandleNumber', () => ({ HandleNumber: () => null }))

let rig: Rig
afterEach(async () => {
  await rig.unmount()
  lines.length = 0
})

describe('the turning ring', () => {
  it.each([
    ['thin', true, false, null, HANDLE_COLOR, 1.5],
    ['thin, pointed at', true, true, null, COLOR_POP, 4],
    ['thin, held', true, false, 12, COLOR_POP, 4],
    ['whole', false, false, null, HANDLE_COLOR, 4],
  ] as const)('%s: has at least a pixel of its rim on either side', async (_how, thin, lit, degrees, color, width) => {
    rig = await mountScene(<TurnRing ring={{ centre: { x: 0, z: 0 }, y: 0, radius: 2 }} lit={lit} degrees={degrees} thin={thin} />)
    const [rim, line] = lines.slice(-2)
    expect(line).toMatchObject({ color, lineWidth: width })
    expect([rim.color, rim.opacity ?? 1]).toEqual([HANDLE_RIM_COLOR, 1])
    expect(rim.renderOrder).toBeLessThan(line.renderOrder)
    expect((rim.lineWidth - line.lineWidth) / 2).toBeGreaterThanOrEqual(1)
  })
})
