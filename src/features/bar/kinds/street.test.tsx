// v57 (SPEC v57 rules 9, 19 and 22): the bar, the strip and More of a street that is held.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../../core/doc'
import { useHouse } from '../../../core/store'
import { useUI } from '../../../core/ui'
import { takeStreet } from '../../site/heldStreet'
import { putStreet } from '../../site/streetEdit'
import { closeStrip, setMore, takePart, toggleChange } from '../barStore'
import { barThing } from '../barThing'
import { pickChange } from '../looks'
import { More } from '../More'
import { SelectionBar } from '../SelectionBar'
import { Strip } from '../Strip'
import { markup, names, open } from '../testBar'

const context = () => useHouse.getState().doc.site.context
beforeEach(() => {
  open(emptyDoc())
  putStreet('top', 'dutch', () => 5)
  putStreet('left', 'dutch')
  takeStreet('left')
})

describe('a street that is held', () => {
  it('has in its bar its picture, Delete, Shuffle and More, and nothing that is done with a selection', () => {
    expect(names(markup(<SelectionBar />))).toEqual(['Dutch row. Change this street', 'Delete', 'Shuffle', 'More'])
  })

  it('has the four in its strip, its own framed; a press changes every side and leaves the neighbours, the wind and the sides', () => {
    toggleChange('street')
    const html = markup(<Strip />)
    expect(html).toContain('<h2>Change this street</h2>')
    expect(names(html)).toEqual(expect.arrayContaining(['Suburb', 'Dutch row', 'Japanese street', 'Village lane']))
    expect(html).toMatch(/data-look="dutch"[^>]*aria-current="true"/)
    const was = context()
    pickChange(barThing()!, 'village')
    expect([context(), useHouse.getState().past.at(-1)?.label]).toEqual([{ ...was, style: 'village' }, 'Street style'])
    pickChange(barThing()!, 'suburb')
    expect(context()).toEqual({ streets: ['top', 'left'], seed: 5, wind: was?.wind })
    expect(names(markup(<SelectionBar />))[0]).toBe('Suburb. Change this street')
    closeStrip()
  })

  it('has in More its neighbours, its hex tiling, the wind and the brief, and none of the rows of a selected thing', () => {
    setMore(true)
    expect(names(markup(<More />))).toEqual(['Close', 'Colour', 'Clay', 'Off', 'On', 'N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'Brief'])
  })
})

describe('Garden in the hand', () => {
  it('has a strip with its four groups to jump to', () => {
    takePart('garden')
    const html = markup(<Strip />)
    expect(html).toContain('<h2>New garden</h2>')
    expect(names(html).slice(0, 5)).toEqual(['Ground', 'Fences', 'Plants', 'Street', 'Close'])
    expect([...html.matchAll(/data-look=/g)]).toHaveLength(34)
    expect(html).toMatch(/data-look="ground:lawn"[^>]*aria-current="true"/)
    expect(useUI.getState().tool).toBe('floor')
  })
})
