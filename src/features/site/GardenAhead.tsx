// v57 (SPEC v57 rule 56): what Garden has in the hand is another part's to draw, and so are its shaders to make ahead (bar/HandsAhead). A
// street shows only marks in the hand, and once it is put there it stays out of the picture until it has its own (StreetLayer).
import { FloorAhead } from '../floors/FloorAhead'
import { PieceAhead } from '../furniture/FurnitureAhead'
import { RailingAhead } from '../railings/RailingAhead'
import type { RailingLook } from '../railings/railingLook'

export function GardenAhead({ look }: { look: string | null }) {
  const [sort, kind] = look?.split(':') ?? []
  if (sort === 'ground') return <FloorAhead look={kind} />
  if (sort === 'fence') return <RailingAhead look={`plain-${kind}` as RailingLook} />
  return sort === 'plant' ? <PieceAhead look={kind} /> : null
}
