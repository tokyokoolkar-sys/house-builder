// The build puts the style sheets one after the other into one file, and there a rule that is not ended takes the next file's with it:
// in v57 the paint picker in More lay over the whole window that way. Read one by one, as while developing, nothing shows it.
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const SHEETS = Object.keys(import.meta.glob('../**/*.css'))

it('every style sheet ends its last rule', () => {
  expect(SHEETS.length).toBeGreaterThan(10)
  const open = SHEETS.filter((path) => {
    const text = readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').trim()
    return !text.endsWith('}') || text.split('{').length !== text.split('}').length
  })
  expect(open).toEqual([])
})
