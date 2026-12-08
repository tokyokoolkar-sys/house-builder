// Edit mode's state (SPEC v9 Q2, Q14): what turns it on and off, and what useEditing reports.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { isEditing, useEditing, useUI } from './ui'

function Probe() {
  return <>{String(useEditing())}</>
}

/** A server render reads the store's first state, so the current one is poured into it for the render. */
function seen(): string {
  const first = useUI.getInitialState() as object
  const saved = { ...first }
  Object.assign(first, useUI.getState())
  const markup = renderToStaticMarkup(<Probe />)
  Object.assign(first, saved)
  return markup
}

beforeEach(() => useUI.setState({ tool: 'select', editing: false }))

describe('edit mode', () => {
  it('starts off', () => {
    expect(useUI.getInitialState().editing).toBe(false)
  })

  it('is on only under the select tool', () => {
    expect(seen()).toBe('false')
    useUI.getState().setEditing(true)
    expect(seen()).toBe('true')
    expect(isEditing({ tool: 'wall', editing: true })).toBe(false)
  })

  it('is left by choosing another tool, but not by choosing select again', () => {
    useUI.getState().setEditing(true)
    useUI.getState().setTool('select')
    expect(useUI.getState().editing).toBe(true)
    useUI.getState().setTool('floor')
    expect(useUI.getState().editing).toBe(false)
  })
})
