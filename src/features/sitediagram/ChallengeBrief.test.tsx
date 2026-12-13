// v23 (SPEC v23 D2): the brief card shows only when it is open and the project has a street to describe.
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { challengeDoc } from './challenge'
import { ChallengeBrief } from './ChallengeBrief'
import { useBrief } from './briefStore'

/** A server render reads each store's first state, so the current one is poured into it for the render. */
function html(element: ReactElement): string {
  const stores = [useHouse, useBrief] as const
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

beforeEach(() => {
  useBrief.setState({ open: true })
  useHouse.getState().load(emptyDoc())
})

describe('the challenge brief card', () => {
  it('renders nothing over a project with no street, even when the flag is open', () => {
    expect(html(<ChallengeBrief />)).toBe('')
  })

  it('renders with a street, when open', () => {
    useHouse.getState().load(challengeDoc(() => 0.5))
    expect(html(<ChallengeBrief />)).toContain('aria-label="Brief"')
  })

  it('renders nothing when closed, even with a street', () => {
    useHouse.getState().load(challengeDoc(() => 0.5))
    useBrief.setState({ open: false })
    expect(html(<ChallengeBrief />)).toBe('')
  })
})
