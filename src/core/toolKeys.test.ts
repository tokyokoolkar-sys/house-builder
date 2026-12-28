// Who hears a tool key, and in what order.
import { afterEach, describe, expect, it } from 'vitest'
import { emitToolKey, subscribeToolKey } from './toolKeys'

let asked: string[] = []
const offs: (() => void)[] = []
const listen = (name: string, takes: boolean, first = false) =>
  offs.push(
    subscribeToolKey('Escape', () => {
      asked.push(name)
      return takes
    }, first),
  )

afterEach(() => {
  offs.splice(0).forEach((off) => off())
  asked = []
})

describe('the first', () => {
  it('are asked the newest first, and one that takes the key ends it there', () => {
    listen('tool', true)
    listen('bar', true, true)
    listen('placing', true, true)
    expect(emitToolKey('Escape')).toBe(true)
    expect(asked).toEqual(['placing'])
  })

  it('pass it on when they have no use for it', () => {
    listen('tool', true)
    listen('bar', true, true)
    listen('placing', false, true)
    emitToolKey('Escape')
    expect(asked).toEqual(['placing', 'bar'])
  })
})

it('all the others hear it, whoever takes it', () => {
  listen('a', true)
  listen('b', false)
  expect(emitToolKey('Escape')).toBe(true)
  expect(asked).toEqual(['a', 'b'])
})
