// v57: what is drawn ahead for the strip is what the strip then wears.
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { StripAhead } from './StripAhead'
import { markup } from './testBar'

const css = readFileSync(new URL('./bar.css', import.meta.url), 'utf8')
/** what the rule with just this selector says */
const rule = (selector: string) => css.replaceAll('\r', '').split('\n' + selector + ' {\n')[1]?.split('}')[0] ?? ''

it('has the ring of the framed picture and the faded ends of a long line, by the rules the strip has them by', () => {
  expect(rule(".hud .picture[aria-current='true']")).toContain('box-shadow: inset')
  for (const ends of ['[data-after]', '[data-before][data-after]']) expect(rule(`.side-view${ends} .side-line`), ends).toContain('mask-image: linear-gradient(')
  const html = markup(<StripAhead />)
  expect(html).toMatch(/class="picture" aria-current="true"/)
  expect(html).toMatch(/class="side-view" data-after=""><div class="side-line"><button/)
  expect(html).toMatch(/class="side-view" data-before="" data-after=""><div class="side-line"><button/)
})

it('is nothing to a pointer, the keys or a screen reader', () => {
  expect(markup(<StripAhead />)).toMatch(/^<div class="strip strip-ahead" aria-hidden="true" inert="">/)
  expect(rule('.hud > .strip-ahead')).toContain('pointer-events: none')
})
