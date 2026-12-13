// v24d (SPEC v24 F2): a drawn floor's own card offers glass, so a glass floor shows its pressed tile; rooms and paint do not.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ALL_FLOOR_FINISH_KINDS, FLOOR_FINISH_KINDS, GLASS_FLOOR_KINDS } from '../../core/constants'
import { FinishTiles } from '../../hud/FinishPicker'
import { SELECTED_FLOOR_KINDS } from './selectedFloorKinds'

describe('the selected floor card offers glass (SPEC v24 F2)', () => {
  it('offers every floor finish and glass', () => {
    expect(SELECTED_FLOOR_KINDS).toEqual([...ALL_FLOOR_FINISH_KINDS, ...GLASS_FLOOR_KINDS])
    expect(SELECTED_FLOOR_KINDS).toContain('glass')
  })

  it('leaves glass out of the room and paint kinds', () => {
    expect(FLOOR_FINISH_KINDS).not.toContain('glass')
  })

  it('shows the pressed glass tile on a glass floor, and an unpressed one on an oak floor', () => {
    const tiles = (kind: string) => renderToStaticMarkup(<FinishTiles family="floor" kinds={SELECTED_FLOOR_KINDS} kind={kind} color="chalk" onKind={() => {}} />)
    expect(tiles('glass')).toMatch(/aria-pressed="true"[^>]*title="Glass"/)
    expect(tiles('oak')).toMatch(/class="finish-tile"[^>]*title="Glass"/)
    expect(tiles('oak')).not.toMatch(/aria-pressed="true"[^>]*title="Glass"/)
  })
})
