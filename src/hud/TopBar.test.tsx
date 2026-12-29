// The top bar in words (SPEC v57 rules 17, 27, 32 and 33). What each of its settings does is pressed in bar/settingsOfTop.test.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../core/ui'
import { markup, names, open } from '../features/bar/testBar'
import { docWith } from '../features/walls/testDocs'
import { chooseCameraMode } from '../features/view/cameraMode'
import { enterView, leaveView } from '../features/view/view'
import { TopBar } from './TopBar'

const words = () => names(markup(<TopBar />)).filter(Boolean)
const lit = () => [...markup(<TopBar />).matchAll(/<button[^>]*aria-pressed="true"[^>]*>([^<]*)</g)].map(([, name]) => name)

beforeEach(() => {
  open(docWith({ w: [0, 0, 4, 0] }))
  useUI.setState({ cameraMode: 'orbit' })
})
afterEach(() => leaveView())

describe('the top bar', () => {
  it('has its words in their order, each with a tooltip, and no Edit button and no picture', () => {
    expect(words()).toEqual(['Undo', 'Redo', 'Measure', 'Orbit', 'Plan', 'Elevation', 'Walk', 'Walls', 'Display', 'Projects'])
    const html = markup(<TopBar />)
    expect(html.match(/class="top-word"/g)).toHaveLength(10)
    expect(html.match(/class="top-word"[^>]*title="[^"]+"/g)).toHaveLength(10)
    expect(html).not.toContain('<svg')
  })

  it('Walls says in its tooltip which of the four it is', () => {
    useUI.getState().setCutaway('roofOff')
    expect(markup(<TopBar />)).toContain('title="Walls: roofs off (C goes round)"')
    useUI.getState().setCutaway('up')
  })
})

describe('the camera (SPEC v14 rule 3)', () => {
  it('lights the one there is', () => {
    expect(lit()).toEqual(['Orbit'])
    chooseCameraMode('plan')
    expect([useUI.getState().viewing, useUI.getState().cameraMode, lit()]).toEqual([null, 'plan', ['Plan']])
  })

  it('enters View mode on Walk, with Walk lit in its bar, and leaves it on Orbit, back to editing', () => {
    chooseCameraMode('walk')
    expect(useUI.getState().viewing).not.toBeNull()
    expect(useUI.getState().cameraMode).toBe('walk')
    expect(markup(<TopBar />)).toContain('aria-label="View mode"')
    expect(lit()).toContain('Walk')
    chooseCameraMode('orbit')
    expect([useUI.getState().viewing, useUI.getState().cameraMode]).toEqual([null, 'orbit'])
  })

  it('stays in View mode from Elevation to Walk, and does nothing on the mode already on', () => {
    chooseCameraMode('elevation')
    const viewing = useUI.getState().viewing
    chooseCameraMode('walk')
    chooseCameraMode('walk')
    expect(useUI.getState().viewing).toBe(viewing)
    expect(useUI.getState().cameraMode).toBe('walk')
  })
})

it('in View mode it has the camera, the way out, the roofs and the blur, and neither Projects nor Display', () => {
  enterView()
  expect(words()).toEqual(['Orbit', 'Plan', 'Elevation', 'Walk', 'View mode', 'Roofs', 'Blur'])
})

it('under 14 px there is no word in the top bar, its panels and the storeys, and no word is hidden in a narrow window', async () => {
  // The test run leaves CSS out of imports, so the sheet is read as a file (node's fs, typed here: no node types in src).
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (path: URL, encoding: 'utf8') => string }
  const css = fs.readFileSync(new URL('./topBar.css', import.meta.url), 'utf8')
  const sizes = [...css.matchAll(/font-size: (\d+)px/g)].map(([, size]) => Number(size))
  expect(Math.min(...sizes)).toBe(14)
  expect(css).not.toContain('display: none')
})
