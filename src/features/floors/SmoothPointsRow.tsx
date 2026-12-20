// v46 (SPEC v46 rules 7, 10, 12): on a floor's card and a flat roof's, every point made Smooth or Sharp at once, one
// undo step each; a pitched roof's card says why it has neither.
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { useEditing } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { setAllSmooth, type SmoothPart } from './smoothEdit'
import './smoothPoints.css'

export const PITCHED_NOTE = 'Smooth points and Roundness: flat roofs only'

export function SmoothPointsRow({ kind, id }: { kind: SmoothPart; id: Id }) {
  const part = useHouse((s) => (kind === 'roof' ? s.doc.roofs[id] : s.doc.floors[id]))
  const pitched = useHouse((s) => kind === 'roof' && s.doc.roofs[id]?.style !== 'flat')
  const editing = useEditing()
  if (!part) return null
  if (pitched) return <p className="points-hint">{PITCHED_NOTE}</p>
  const all = part.nodes.every((_, i) => part.smooth?.[i])
  const none = !part.smooth?.some(Boolean)
  return (
    <>
      <OptionGroup label="Points">
        <OptionButton selected={all} onClick={() => setAllSmooth(kind, id, true)}>
          All points smooth
        </OptionButton>
        <OptionButton selected={none} onClick={() => setAllSmooth(kind, id, false)}>
          All points sharp
        </OptionButton>
      </OptionGroup>
      <p className="points-hint">{editing ? 'Double-click a point to make it Smooth or Sharp.' : 'Tab, then double-click a point to make it Smooth or Sharp.'}</p>
    </>
  )
}
