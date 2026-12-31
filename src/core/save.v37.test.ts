// v57 (save v37, SPEC v57 rule 49): glass that swings, in the file and through everything that carries a door about.
import { describe, expect, it } from 'vitest'
import { DOOR_SPECS } from '../features/bar/partPictures'
import { expandRepeats } from '../features/repeat/expand'
import { readPart } from '../features/repeat/parts'
import { addOpening, docWith } from '../features/walls/testDocs'
import { copyText, parseClip } from './clipboard'
import { emptyDoc } from './doc'
import { patched } from './editEach'
import { extractGroup, insertClip } from './group'
import { docText, parseDoc } from './save'
import type { HouseDoc } from './types'

function house(): HouseDoc {
  const doc = docWith({ w: [0, 0, 4, 0] })
  Object.assign(addOpening(doc, 'o', 'w', 2).openings.o, structuredClone(DOOR_SPECS.swing))
  return doc
}
const read = (doc: HouseDoc, version: number = doc.version) => parseDoc(JSON.stringify({ ...JSON.parse(docText(doc)), version }))
const glazings = (doc: Pick<HouseDoc, 'openings'>) => Object.values(doc.openings).map(({ glazing }) => glazing)

describe('save v37', () => {
  it('a new house is v37, and a glass door reads back as written', () => {
    expect(emptyDoc().version).toBe(37)
    expect(read(house())).toEqual(house())
  })

  it('a file of an older format that says so is refused, as every other word there is', () => {
    const [hinged, open] = [read(house(), 36), read({ ...house(), openings: { o: { ...house().openings.o, glazing: 'open' as never } } }, 36)]
    if (!(hinged instanceof Error) || !(open instanceof Error)) throw new Error('read')
    expect(hinged.message).toContain('openings.o.glazing')
    expect(hinged.message.replace('hinged', 'open')).toBe(open.message)
  })

  it('an older file with none of it reads as it was', () => {
    for (const glazing of [undefined, 'fixed', 'sliding'] as const) {
      const doc = house()
      if (glazing) doc.openings.o.glazing = glazing
      else delete doc.openings.o.glazing
      expect(read(doc, 36)).toEqual(doc)
    }
  })

  it('a copy of the door alone and one with its wall have it, and so has a saved part of either', () => {
    const doc = house()
    for (const kind of ['opening', 'wall'] as const) {
      const { text } = copyText(doc, [{ kind, id: kind === 'wall' ? 'w' : 'o' }])!
      for (const held of [parseClip(text), readPart({ id: 'p', name: 'Door', text, savedAt: 0 } as never)]) {
        if (!held) throw new Error('nothing held')
        expect('opening' in held ? held.opening.glazing : held.clip.openings.map(({ glazing }) => glazing)[0]).toBe('hinged')
      }
    }
  })

  it('pasted, turned, mirrored and repeated with its wall it swings too, and a mirror keeps its flip as it keeps that of a Door', () => {
    const doc = house()
    const { clip } = extractGroup(doc, [{ kind: 'wall', id: 'w' }])
    for (const flip of [false, true])
      for (const placement of [{ mirror: 'x' }, { mirror: 'z' }, { quarterTurns: 1 }, {}] as const)
        for (const spec of [DOOR_SPECS.swing, DOOR_SPECS.door]) {
          const own = { ...clip, openings: clip.openings.map((one) => ({ ...patched(one, { glazing: undefined }), ...spec, flip })) }
          const placed = insertClip(doc, own, { centre: { x: 0, z: 0 }, ...placement }, { replace: true })
          if ('error' in placed) throw new Error(placed.error)
          expect(Object.values(placed.doc.openings).map((one) => [one.glazing, one.flip])).toEqual([['glazing' in spec ? spec.glazing : undefined, flip]])
        }
    const row = expandRepeats({ ...doc, repeats: { q: { id: 'q', members: [{ kind: 'wall', id: 'w' }], along: { x: 0, y: 0, z: 2 }, count: 3 } } })
    expect(glazings(row)).toEqual(['hinged', 'hinged', 'hinged'])
  })
})
