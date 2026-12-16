import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CardNumber } from './fields'
import { fieldStep, type Draft, type FieldEvent } from './fieldSession'

const RULE = { min: 0.02, max: 3, step: 0.005 }

/** Sends events to one box as the component does, keeping the draft and every commit. */
function box(value: number) {
  let draft: Draft = null
  const commits: number[] = []
  const drafts: Draft[] = []
  const send = (event: FieldEvent) => {
    const next = fieldStep(value, RULE, draft, event)
    draft = next.draft
    drafts.push(draft)
    if (next.commit !== null) {
      commits.push(next.commit)
      value = next.commit
    }
  }
  return { send, commits, drafts, value: () => value }
}

describe("the pattern card's number box (the prototype's clamp-per-keystroke bug)", () => {
  it('typing "0.2" into a box with a 0.02 minimum keeps every keystroke and settles on 0.2', () => {
    const b = box(0.24)
    b.send({ type: 'focus' })
    for (const text of ['', '0', '0.', '0.2']) b.send({ type: 'type', text })
    expect(b.drafts.slice(1)).toEqual(['', '0', '0.', '0.2'])
    expect(b.commits).toEqual([])
    b.send({ type: 'settle' })
    expect(b.commits).toEqual([0.2])
  })

  it('settles below the minimum only when it is left, pulled in then', () => {
    const b = box(0.24)
    b.send({ type: 'focus' })
    b.send({ type: 'type', text: '0' })
    expect(b.commits).toEqual([])
    b.send({ type: 'settle' })
    expect(b.commits).toEqual([0.02])
  })

  it('arrow keys step from what is typed, each step one commit', () => {
    const b = box(0.24)
    b.send({ type: 'focus' })
    b.send({ type: 'type', text: '0.3' })
    b.send({ type: 'step', direction: 1 })
    expect(b.commits).toEqual([0.305])
    b.send({ type: 'step', direction: -1 })
    expect(b.commits).toEqual([0.305, 0.3])
    b.send({ type: 'settle' })
    expect(b.commits).toEqual([0.305, 0.3])
  })

  it('Escape, text that is no number, and a box left untouched commit nothing', () => {
    const b = box(0.0375)
    b.send({ type: 'focus' })
    b.send({ type: 'settle' })
    b.send({ type: 'focus' })
    b.send({ type: 'type', text: 'abc' })
    b.send({ type: 'settle' })
    b.send({ type: 'focus' })
    b.send({ type: 'type', text: '1' })
    b.send({ type: 'cancel' })
    expect(b.commits).toEqual([])
  })

  it('the box shows the value as formatted, with its − and + named', () => {
    const html = renderToStaticMarkup(<CardNumber label="Across" value={0.2} rule={RULE} format={(v) => `${v.toFixed(2)} m`} onCommit={() => {}} />)
    expect(html).toContain('value="0.20 m"')
    expect(html).toContain('aria-label="Smaller across"')
    expect(html).toContain('aria-label="Larger across"')
  })
})
