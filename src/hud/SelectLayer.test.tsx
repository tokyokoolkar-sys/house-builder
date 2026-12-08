// Escape under the select tool, with the select tool's own layer listening (SPEC v9 Q2).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { handleKeyDown } from '../core/keyboard'
import { useUI } from '../core/ui'
import { groundSubscribers } from '../scene/groundPointer'
import { mountScene, type Rig } from '../features/walls/testRig'
import { SelectLayer } from './SelectLayer'

let rig: Rig
const wall = { kind: 'wall', id: 'w' } as const

const press = (key: string) =>
  act(async () =>
    handleKeyDown({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, target: null, preventDefault: () => {} }),
  )

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useUI.setState({ tool: 'select', editing: false, viewing: null })
  useUI.getState().setSelection(wall)
  rig = await mountScene(<SelectLayer />)
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('Escape under the select tool', () => {
  it('clears the selection out of edit mode', async () => {
    await press('Escape')
    expect(useUI.getState().selection).toBeNull()
  })

  it('leaves edit mode and keeps the selection; the next press clears it', async () => {
    await press('Tab')
    expect(useUI.getState().editing).toBe(true)
    await press('Escape')
    expect([useUI.getState().editing, useUI.getState().selection]).toEqual([false, wall])
    await press('Escape')
    expect(useUI.getState().selection).toBeNull()
  })
})
