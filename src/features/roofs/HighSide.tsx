// A shed's "High side" (SPEC v15 rule 13): four buttons, one per edge, named as the Overhang field names them.
import type { RoofShape } from '../../core/types'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { commitRoof, withHighEdge } from './edit'

export function HighSide({ roof }: { roof: RoofShape }) {
  const high = roof.highEdge ?? 0
  return (
    <OptionGroup label="High side">
      {roof.nodes.map((_, edge) => (
        <OptionButton key={edge} selected={high === edge} onClick={() => commitRoof('Change roof high side', roof, withHighEdge(roof, edge))}>
          {`Edge ${edge + 1}`}
        </OptionButton>
      ))}
    </OptionGroup>
  )
}
