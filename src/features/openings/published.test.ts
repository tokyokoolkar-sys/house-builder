// v56: a published house is looked through once for all the questions about its openings (isPublished); a working copy each time.
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening } from '../../core/types'
import { isPublished, publish } from '../../core/untouched'
import { houseView } from '../../core/view'
import { wall } from '../walls/testDocs'
import { holesOn, readingOf, standingOf, throughPieces } from './runs'
import { standingProblems } from './stand'

const windowOn = (id: string, wallId: string, offset: number): Opening => ({ id, wallId, offset, flip: false, frame: DEFAULT_FINISH.wall(), leaf: DEFAULT_FINISH.wall(), ...structuredClone(OPENING_PRESETS.windowSmall) }) as Opening

/** Two storeys of one long wall in two pieces, a window on each. */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 2.8 })
  for (const levelId of doc.levels.map(({ id }) => id))
    for (const [k, [a, b]] of [[0, 4], [4, 8]].entries()) {
      const id = `${levelId}${k}`
      doc.walls[id] = { ...wall(id, [a, 0, b, 0]), levelId }
      doc.openings[`o-${id}`] = windowOn(`o-${id}`, id, 2)
    }
  return doc
}

/** All that is read of a house's openings, as text. */
const read = (doc: HouseDoc) =>
  JSON.stringify([
    Object.values(doc.openings).map((one) => standingOf(doc, one)),
    [...holesOn(doc)],
    [...standingProblems(doc)],
    doc.levels.map(({ id }) => throughPieces(doc, id)),
  ])

describe('what is read of a published house', () => {
  const store = () => useHouse.getState()
  beforeEach(() => store().load(house()))

  it('is what a copy never asked before gives, after every kind of change', () => {
    const steps: [what: string, step: (() => void) | ((draft: HouseDoc) => void)][] = [
      ['a wall moved', (d) => void ((d.walls.up0.a.z = 1), (d.walls.up0.b.z = 1))],
      ['a wall thicker', (d) => void (d.walls.ground1.thickness = 0.4)],
      ['a wall lower than its window', (d) => void (d.walls.up1.height = 1)],
      ['a window along', (d) => void (d.openings['o-ground0'].offset = 3.6)],
      ['a window up through the floor', (d) => void ((d.openings['o-ground1'].sill = 0.5), (d.openings['o-ground1'].height = 4))],
      ['the storey higher', (d) => void (d.levels[0].height = 3.4)],
      ['a wall to the roof', (d) => void (d.walls.up1.toRoof = true)],
      ['a wall and its window gone', (d) => void (delete d.openings['o-up0'], delete d.walls.up0)],
      ['a window more', (d) => void (d.openings.more = windowOn('more', 'ground0', 1))],
    ]
    const seen = new Set<string>()
    const held = (what: string) => {
      const { doc } = store()
      expect(isPublished(doc) && isPublished(houseView(doc)), what).toBe(true)
      expect(read(doc), what).toBe(read(structuredClone(doc)))
      seen.add(read(doc))
    }
    held('loaded')
    for (const [what, step] of steps) {
      store().commit(what, step as (draft: HouseDoc) => void)
      held(what)
    }
    expect(seen.size).toBe(steps.length + 1)
    for (const [what] of steps) {
      store().undo()
      held(`undone: ${what}`)
    }
    for (const [what] of steps) {
      store().redo()
      held(`redone: ${what}`)
    }
    store().load(house())
    held('loaded again')
    expect(seen.size).toBe(steps.length + 1)
  })

  it('is not what a working copy read from it is given, nor what one changed between two reads', () => {
    store().commit('Move', (draft) => {
      const before = read(draft)
      draft.openings['o-ground0'] = { ...draft.openings['o-ground0'], offset: 1.5 }
      expect(isPublished(draft)).toBe(false)
      expect(read(draft)).not.toBe(before)
      expect(read(draft)).toBe(read(structuredClone(draft)))
    })
    expect(read(store().doc)).toBe(read(structuredClone(store().doc)))
  })

  it('cannot be written to, nor can its view with the copies of a repeat', () => {
    store().commit('Repeat', (d) => void (d.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'up1' }], along: { x: 0, y: 0, z: 3 }, count: 3 }))
    const view = houseView(store().doc)
    expect(Object.keys(view.walls).length).toBe(Object.keys(store().doc.walls).length + 2)
    for (const shown of [store().doc, view]) {
      expect(isPublished(shown)).toBe(true)
      expect(() => (shown.openings = {})).toThrow()
      expect(() => (shown.levels[0].height = 1)).toThrow()
      for (const one of [...Object.values(shown.walls), ...Object.values(shown.openings)]) expect(() => (one.hidden = true)).toThrow()
      for (const one of Object.values(shown.walls)) expect(() => (one.a.x = 9)).toThrow()
    }
  })

  it('is looked for once, however often it is asked', () => {
    let looks = 0
    const { roofs, ...rest } = house()
    const doc = Object.defineProperty(rest, 'roofs', { enumerable: true, get: () => (looks++, roofs) }) as HouseDoc
    for (let i = 0; i < 50; i++) readingOf(doc)
    expect(looks).toBeGreaterThanOrEqual(50)
    publish(doc)
    const first = readingOf(doc)
    looks = 0
    for (let i = 0; i < 50; i++) expect(readingOf(doc)).toBe(first)
    expect(looks).toBe(0)
  })
})
