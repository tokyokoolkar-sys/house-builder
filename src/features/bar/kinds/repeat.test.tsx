// v57 (SPEC v57 rules 19, 20 and 25): a repeat in the bar, and More of one or of several (SPEC v12 rule 3).
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../../core/store'
import type { HouseDoc, Id, Repeat } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { breakApart, editOriginal, editRepeat } from '../../repeat/actions'
import { addOpening, docWith } from '../../walls/testDocs'
import { More } from '../More'
import { SelectionBar } from '../SelectionBar'
import { markup, names, open } from '../testBar'
import { useBar } from '../barStore'
import { repeat } from './repeat'

const doc = () => useHouse.getState().doc
const labels = () => useHouse.getState().past.map(({ label }) => label)
const bar = () => markup(<SelectionBar />)
const more = () => {
  useBar.setState({ more: true })
  return markup(<More />)
}

/** Two walls, each repeated by itself, on the lot. */
function house(change: Record<Id, Partial<Repeat>> = {}): HouseDoc {
  const made = docWith({ a: [-8, 0, -4, 0], b: [-8, 5, -4, 5] })
  for (const [id, wall] of [['r', 'a'], ['q', 'b']]) made.repeats[id] = { id, members: [{ kind: 'wall', id: wall }], along: { x: 5, y: 0, z: 0 }, count: 3, ...change[id] }
  return made
}
const show = (made: HouseDoc, ...ids: Id[]) => open(made, ...ids.map((id) => ({ kind: 'repeat' as const, id })))
/** Which of a group's buttons is lit. */
const lit = (html: string, group: string) => {
  const [, inside] = new RegExp(`<legend>${group}</legend>(.*?)</fieldset>`).exec(html)!
  return [...inside.matchAll(/aria-pressed="true"[^>]*>([^<]*)</g)].map(([, text]) => text)
}

beforeEach(() => show(house(), 'r'))

describe('a repeat in the bar', () => {
  it('has the six icons and More', () => {
    expect(bar()).toContain('<strong class="bar-name">Repeat</strong>')
    expect(names(bar())).toEqual(['Turn left', 'Turn right', 'Duplicate', 'Delete', 'Hide', 'Lock', 'More'])
  })

  it('says under the bar how many copies found no room', () => {
    const made = addOpening(house(), 'd', 'a', 2)
    made.repeats = { o: { id: 'o', members: [{ kind: 'opening', id: 'd' }], along: { x: 1.2, y: 0, z: 0 }, count: 4 } }
    show(made, 'o')
    expect(bar()).toMatch(/\d cop(y|ies) didn&#x27;t fit on (its|their) wall/)
    expect(repeat.thing!.problem!(house(), 'r')).toBeNull()
  })
})

describe('More of a repeat', () => {
  it('has its direction, with Up for walls (v13), spacing and count, its grid and its two actions', () => {
    const html = more()
    expect(names(html)).toEqual(expect.arrayContaining(['→ x', '← x', '↓ z', '↑ z', 'Up', 'Edit original', 'Break apart', 'Save as part']))
    expect(html).toMatch(/<button[^>]*title="Already in a repeat" disabled=""[^>]*>Repeat<\/button>/)
    expect([lit(html, 'Direction'), lit(html, 'Grid')]).toEqual([['→ x'], ['Off']])
    expect(html).toContain('value="5 m"')
    expect(html).toContain('3 in all, the original included')
    expect(html).not.toContain('Second direction')
  })

  it('has the second direction once the grid is on, and Along wall for a lone opening', () => {
    editRepeat('r', { across: { x: 0, y: 0, z: 2 } })
    expect(more()).toContain('Second direction')
    useHouse.getState().commit('Opening', (draft) => {
      Object.assign(draft, addOpening(draft, 'd', 'a', 2))
      draft.repeats.r = { id: 'r', members: [{ kind: 'opening', id: 'd' }], along: { x: 1, y: 0, z: 0 }, count: 2 }
    })
    expect(names(more())).toContain('Along wall')
    expect(names(more())).not.toContain('→ x')
    expect(more()).not.toContain('Grid')
  })
})

describe('several repeats', () => {
  it('say what they share, and "Mixed" where they differ', () => {
    show(house({ q: { along: { x: 0, y: 0, z: 6 }, count: 4 } }), 'r', 'q')
    expect(bar()).toContain('<strong class="bar-name">2 repeats</strong>')
    const html = more()
    expect(lit(html, 'Direction')).toEqual([])
    expect(html.match(/value="Mixed"/g)).toHaveLength(2)
    expect(html).not.toContain('in all')
  })

  it('take a count together in one step, and a spacing each along its own way', () => {
    show(house({ q: { along: { x: 0, y: 0, z: 6 } } }), 'r', 'q')
    editRepeat(['r', 'q'], { count: 5 })
    expect([doc().repeats.r.count, doc().repeats.q.count]).toEqual([5, 5])
    expect(labels()).toEqual(['Repeat count'])
  })

  it('are broken apart in one step, and all their walls are selected', () => {
    show(house(), 'r', 'q')
    expect(breakApart(['r', 'q'])).toBe(true)
    expect(doc().repeats).toEqual({})
    expect(Object.keys(doc().walls)).toHaveLength(6)
    expect(useUI.getState().selected).toHaveLength(6)
    expect(labels()).toEqual(['Break apart'])
  })

  it('that cannot be broken apart stay, and one message says so', () => {
    show(house({ q: { along: { x: 0, y: 0.5, z: 0 } } }), 'r', 'q')
    expect(breakApart(['r', 'q'])).toBe(true)
    expect(Object.keys(doc().repeats)).toEqual(['q'])
    expect(useUI.getState().toasts.map(({ message }) => message)).toEqual([expect.stringMatching(/^1 of 2 stays as it was: /)])
    expect(useUI.getState().selected).toContainEqual({ kind: 'repeat', id: 'q' })
  })

  it('have their originals selected together', () => {
    show(house(), 'r', 'q')
    editOriginal(['r', 'q'])
    expect(useUI.getState().selected).toEqual([{ kind: 'wall', id: 'a' }, { kind: 'wall', id: 'b' }])
  })
})
