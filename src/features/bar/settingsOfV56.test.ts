// SPEC v57 rule 36: every setting of v56 can still be reached. settingsOfV56.json is what was read off the running game of v56, card by
// card. Each kind goes through its own views in a file of its own (settingsOf...test.tsx, with settingsKit); here none is left out.
import { expect, it } from 'vitest'
import SETTINGS from './settingsOfV56.json'
import { STILL_TO_COME, VIEWS } from './settingsViews'

it('every view of the list is looked at in one of the files, or is one whose piece has yet to come', () => {
  expect([...Object.values(VIEWS).flat(), ...STILL_TO_COME].sort()).toEqual(Object.keys(SETTINGS).sort())
})

it('every kind has its file, which goes through all of its views, and every file its kind', () => {
  const files = import.meta.glob<string>('./settingsOf*.test.tsx', { query: '?raw', import: 'default', eager: true })
  const fileOf = (kind: string) => `./settingsOf${kind[0].toUpperCase()}${kind.slice(1)}.test.tsx`
  expect(Object.keys(files).sort()).toEqual(Object.keys(VIEWS).map(fileOf).sort())
  for (const kind of Object.keys(VIEWS)) expect(files[fileOf(kind)]).toContain(`allViewsOf('${kind}', `)
})
