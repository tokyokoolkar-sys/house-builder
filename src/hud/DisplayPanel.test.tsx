// Display's rows as they show what is set (SPEC v9 Q15, v21 rule 1, v31, v57 rule 29). They are pressed in bar/settingsOfTop.test.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../core/doc'
import { useLookStore } from '../core/look'
import { usePhotoStore } from '../core/photo'
import { useUI } from '../core/ui'
import { markup, open } from '../features/bar/testBar'
import { DisplayPanel } from './DisplayPanel'

const html = () => markup(<DisplayPanel onPicture={() => {}} />)
/** which button of a row is lit */
const chosen = (label: string) => {
  const all = html()
  return /aria-pressed="true"[^>]*>([^<]*)</.exec(all.slice(all.indexOf(`>${label}<`)))?.[1]
}

beforeEach(() => {
  open(emptyDoc())
  useUI.setState({ cameraMode: 'orbit', gridShown: true, gridSizes: { wall: 1, shape: 0.5 }, objectSnap: true })
  useLookStore.setState({ look: 'new' })
})

it('has its groups in their order', () => {
  expect([...html().matchAll(/<h2[^>]*>([^<]*)</g)].map(([, name]) => name)).toEqual(['Shown', 'Light', 'Look', 'Blur', 'View mode'])
})

describe('the grid', () => {
  it('shows the grid on and the default sizes chosen', () => {
    expect(['Grid', 'Snap to objects', 'Grid for walls', 'Grid for points'].map(chosen)).toEqual(['On', 'On', '1 m', '0.5 m'])
    expect(html().match(/>(0\.1|0\.25|0\.5|1) m</g)).toEqual(['>0.25 m<', '>0.5 m<', '>1 m<', '>0.1 m<', '>0.25 m<', '>0.5 m<'])
  })

  it('follows the sizes, the grid and the snapping as they change', () => {
    useUI.getState().setGridSizes({ wall: 0.25 })
    useUI.getState().setGridSizes({ shape: 0.1 })
    useUI.getState().toggleGrid()
    useUI.getState().setObjectSnap(false)
    expect(['Grid', 'Snap to objects', 'Grid for walls', 'Grid for points'].map(chosen)).toEqual(['Off', 'Off', '0.25 m', '0.1 m'])
  })
})

describe('the look', () => {
  it('shows the one chosen, also where Plan draws Classic', () => {
    expect(chosen('Look')).toBe('New')
    // The heading of the group is the same word: the row comes after it.
    useUI.setState({ cameraMode: 'plan' })
    expect(chosen('Look')).toBe('New')
    useLookStore.setState({ look: 'classic' })
    expect(chosen('Look')).toBe('Classic')
  })

  it('has the photo textures, on either renderer', () => {
    usePhotoStore.setState({ photo: 'off' })
    expect(chosen('Photo textures')).toBe('Off')
    usePhotoStore.setState({ photo: 'on' })
    expect(chosen('Photo textures')).toBe('On')
  })
})
