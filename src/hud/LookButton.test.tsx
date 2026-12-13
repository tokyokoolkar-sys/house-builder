// The Look switch (SPEC v21 rule 1): pressed while New is chosen, and titled for both looks.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { useLookStore } from '../core/look'
import { LookButton } from './ActionCluster'

/** A server render reads the store's first state, so the current one is poured into that object for the render. */
function html(): string {
  const first = useLookStore.getInitialState()
  const saved = { ...first }
  Object.assign(first, useLookStore.getState())
  const markup = renderToStaticMarkup(<LookButton />)
  Object.assign(first, saved)
  return markup
}

beforeEach(() => useLookStore.setState({ look: 'classic' }))

describe('the Look switch', () => {
  it('is not pressed in Classic and pressed in New', () => {
    expect(html()).toMatch(/aria-pressed="false"/)
    useLookStore.setState({ look: 'new' })
    expect(html()).toMatch(/aria-pressed="true"/)
  })

  it('is labelled Look, with the title that says what it switches between', () => {
    const markup = html()
    expect(markup).toContain('aria-label="Look"')
    expect(markup).toContain('title="Look: Classic or New"')
  })
})
