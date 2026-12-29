// The top bar's Edit button (SPEC v9 Q2) and the grid popover (Q15).
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { chooseCameraMode } from '../features/view/cameraMode'
import { enterView, leaveView } from '../features/view/view'
import { ActionCluster, GridPopover } from './ActionCluster'

/** A server render reads each store's first state, so the current one is poured into it for the render. */
function html(element: ReactElement): string {
  const stores = [useUI, useHouse] as const
  const restore = stores.map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(element)
  restore.forEach((undo) => undo())
  return markup
}
const editButton = () => html(<ActionCluster />).match(/<button[^>]*aria-label="Edit"[^>]*>/)?.[0]
/** each pressed option button's label, row by row */
const pressed = (markup: string) => [...markup.matchAll(/aria-pressed="true"[^>]*>([^<]*)</g)].map((match) => match[1])

beforeEach(() => {
  useUI.setState({ cameraMode: 'orbit', tool: 'select', editing: false, viewing: null, gridShown: true, gridSizes: { wall: 1, shape: 0.5 }, objectSnap: true })
})
afterEach(() => leaveView())

describe('the Edit button', () => {
  it('is there under the select tool, lit while editing, first in the bar', () => {
    expect(editButton()).toContain('aria-pressed="false"')
    useUI.getState().setEditing(true)
    expect(editButton()).toContain('aria-pressed="true"')
    expect(html(<ActionCluster />).match(/aria-label="([^"]*)"/g)?.slice(1, 2)).toEqual(['aria-label="Edit"'])
  })

  it('is not there under another tool or in view mode', () => {
    useUI.getState().setTool('wall')
    expect(editButton()).toBeUndefined()
    useUI.getState().setTool('select')
    enterView()
    expect(editButton()).toBeUndefined()
  })

  it('is marked as the one button a Tab still switches edit mode from', () => {
    expect(editButton()).toContain('data-edit-mode-switch=""')
    expect(html(<ActionCluster />).match(/data-edit-mode-switch/g)).toHaveLength(1)
  })
})

describe('the grid popover', () => {
  it('shows the grid on and the default sizes chosen', () => {
    const markup = html(<GridPopover onClose={() => {}} />)
    expect(markup).toContain('Show grid')
    expect(pressed(markup)).toEqual(['On', 'On', '1 m', '0.5 m'])
    expect(markup.match(/>(0\.1|0\.25|0\.5|1) m</g)).toEqual(['>0.25 m<', '>0.5 m<', '>1 m<', '>0.1 m<', '>0.25 m<', '>0.5 m<'])
  })

  it('follows the sizes and the grid as they change', () => {
    useUI.getState().setGridSizes({ wall: 0.25 })
    useUI.getState().setGridSizes({ shape: 0.1 })
    useUI.getState().toggleGrid()
    expect(pressed(html(<GridPopover onClose={() => {}} />))).toEqual(['Off', 'On', '0.25 m', '0.1 m'])
  })

  it('has the Snap to objects switch right after Show grid, on by default', () => {
    const markup = html(<GridPopover onClose={() => {}} />)
    expect(markup.indexOf('Snap to objects')).toBeGreaterThan(markup.indexOf('Show grid'))
    expect(markup.indexOf('Snap to objects')).toBeLessThan(markup.indexOf('Walls'))
    expect(pressed(markup)[1]).toBe('On')
  })

  it('shows the switch as Off once object snapping is turned off', () => {
    useUI.getState().setObjectSnap(false)
    expect(useUI.getState().objectSnap).toBe(false)
    expect(pressed(html(<GridPopover onClose={() => {}} />))).toEqual(['On', 'Off', '1 m', '0.5 m'])
  })
})

describe('the camera switch (SPEC v14 rule 3)', () => {
  const cameraButtons = (markup: string) =>
    [...markup.matchAll(/<button[^>]*aria-label="(Orbit|Plan|Elevation|Walk)"[^>]*aria-pressed="(true|false)"/g)].map((m) => [m[1], m[2]])

  it('can go icons only: each label is a camera-label, hidden under 1400 px (v57: until the new top bar), the name kept as aria-label and title', async () => {
    const markup = html(<ActionCluster />)
    const buttons = [...markup.matchAll(/<button[^>]*class="[^"]*camera-button[^"]*"[^>]*>[\s\S]*?<\/button>/g)].map(([button]) => button)
    expect(buttons).toHaveLength(4)
    for (const [button, name] of buttons.map((button, i) => [button, ['Orbit', 'Plan', 'Elevation', 'Walk'][i]])) {
      expect(button).toContain(`aria-label="${name}"`)
      expect(button).toMatch(/title="[^"]+"/)
      expect(button).toContain(`<span class="camera-label" aria-hidden="true">${name}</span>`)
    }
    // The test run leaves CSS out of imports, so the sheet is read as a file (node's fs, typed here: no node types in src).
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (path: URL, encoding: 'utf8') => string }
    const css = fs.readFileSync(new URL('./hud.css', import.meta.url), 'utf8')
    expect(css).toMatch(/@media \(max-width: 1399\.98px\) \{\s*\.camera-label \{\s*display: none;/)
  })

  it('has Orbit, Plan, Elevation and Walk before the cutaway button, Orbit pressed', () => {
    const markup = html(<ActionCluster />)
    expect(cameraButtons(markup)).toEqual([
      ['Orbit', 'true'],
      ['Plan', 'false'],
      ['Elevation', 'false'],
      ['Walk', 'false'],
    ])
    expect(markup.indexOf('aria-label="Walk"')).toBeLessThan(markup.indexOf('aria-label="Cutaway mode'))
  })

  it('enters View mode on Walk, with Walk pressed in the View mode bar', () => {
    chooseCameraMode('walk')
    expect(useUI.getState().viewing).not.toBeNull()
    expect(useUI.getState().cameraMode).toBe('walk')
    const markup = html(<ActionCluster />)
    expect(markup).toContain('aria-label="View mode"')
    expect(cameraButtons(markup).find(([, on]) => on === 'true')).toEqual(['Walk', 'true'])
  })

  it('leaves View mode on Orbit, back to editing', () => {
    chooseCameraMode('walk')
    chooseCameraMode('orbit')
    expect(useUI.getState().viewing).toBeNull()
    expect(useUI.getState().cameraMode).toBe('orbit')
  })

  it('stays editing on Plan from Orbit', () => {
    chooseCameraMode('plan')
    expect(useUI.getState().viewing).toBeNull()
    expect(useUI.getState().cameraMode).toBe('plan')
    expect(cameraButtons(html(<ActionCluster />))[1]).toEqual(['Plan', 'true'])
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
