// The Projects button and menu (SPEC v22 P4).
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { changedLabel, deleteQuestion, useProjects } from '../core/projects'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { enterView, leaveView } from '../features/view/view'
import { ActionCluster } from './ActionCluster'
import { ProjectsPanel } from './ProjectsPanel'
import { renameHandlers } from './renameField'

/** A server render reads each store's first state, so the current one is poured into it for the render. */
function html(element: ReactElement): string {
  const stores = [useUI, useHouse, useProjects] as const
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

afterEach(() => {
  leaveView()
  useProjects.setState({ projects: [], openId: null })
})

describe('the Projects button', () => {
  it('sits with Export and Import, and is not in View mode (as Export is not)', () => {
    useUI.setState({ cameraMode: 'orbit', tool: 'select', viewing: null })
    const labels: string[] = html(<ActionCluster />).match(/aria-label="([^"]*)"/g) ?? []
    const at = labels.indexOf('aria-label="Projects"')
    expect(at).toBeGreaterThan(-1)
    expect(labels[at + 1]).toBe('aria-label="Export house"')
    enterView()
    expect(html(<ActionCluster />)).not.toContain('aria-label="Projects"')
    expect(html(<ActionCluster />)).not.toContain('aria-label="Export house"')
  })
})

describe('the Projects menu', () => {
  it('lists the projects with New on top, and marks the open one', () => {
    useProjects.setState({
      projects: [
        { id: 'house', name: 'My house', key: 'house-builder:doc', changed: 0 },
        { id: 'b', name: 'Barn', key: 'house-builder:doc:b', changed: 1 },
      ],
      openId: 'house',
    })
    const markup = html(<ProjectsPanel onClose={() => {}} />)
    expect(markup.indexOf('>New<')).toBeLessThan(markup.indexOf('My house'))
    expect(markup).toMatch(/aria-current="true"[^]*My house/)
    expect(markup.match(/aria-current/g)).toHaveLength(1)
    expect(markup).toMatch(/aria-label="Open My house" aria-pressed="true" disabled/)
    expect(markup).toMatch(/aria-label="Open Barn" aria-pressed="false"/)
    for (const action of ['Rename', 'Duplicate', 'Delete']) expect(markup).toContain(`aria-label="${action} Barn"`)
  })

  it('cannot delete the last project', () => {
    useProjects.setState({ projects: [{ id: 'house', name: 'My house', key: 'house-builder:doc', changed: 0 }], openId: 'house' })
    expect(html(<ProjectsPanel onClose={() => {}} />)).toMatch(/aria-label="Delete My house" title="The last project cannot be deleted" disabled/)
  })

  it('asks a delete by name, and says when each was changed', () => {
    expect(deleteQuestion('Barn')).toBe('Delete "Barn"? This cannot be undone.')
    const now = Date.UTC(2026, 11, 13, 12)
    expect(changedLabel(now - 20_000, now)).toBe('just now')
    expect(changedLabel(now - 5 * 60_000, now)).toBe('5 min ago')
    expect(changedLabel(now - 3 * 3600_000, now)).toBe('3 h ago')
    expect(changedLabel(0, now)).toBe('earlier')
  })
})

describe('the rename field', () => {
  const field = () => {
    const rename = vi.fn()
    const done = vi.fn()
    return { rename, done, ...renameHandlers({ current: false }, rename, done) }
  }
  const key = (name: string, value: string) => ({ key: name, currentTarget: { value }, stopPropagation: () => {} })

  it('Escape cancels, also when the blur of the closing field follows', () => {
    const one = field()
    one.onKeyDown(key('Escape', 'Shed'))
    one.onBlur({ currentTarget: { value: 'Shed' } })
    expect(one.rename).not.toHaveBeenCalled()
    expect(one.done).toHaveBeenCalledTimes(1)
  })

  it('Enter and leaving the field rename', () => {
    const one = field()
    one.onKeyDown(key('Enter', 'Shed'))
    expect(one.rename).toHaveBeenCalledWith('Shed')
    const two = field()
    two.onBlur({ currentTarget: { value: 'Barn' } })
    expect(two.rename).toHaveBeenCalledWith('Barn')
  })
})
