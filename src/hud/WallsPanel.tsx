// v57 (SPEC v57 rule 28): how much of the house is cut away to see into it. C goes round the four.
import type { CutawayMode } from '../core/types'
import { useUI } from '../core/ui'
import { OptionButton } from './controls'
import { TopPanel } from './TopPanel'

const WALLS: readonly { mode: CutawayMode; name: string }[] = [
  { mode: 'up', name: 'Walls up' },
  { mode: 'roofOff', name: 'Roofs off' },
  { mode: 'cutaway', name: 'Cutaway' },
  { mode: 'down', name: 'Walls down' },
]

export function WallsPanel() {
  const cutaway = useUI((s) => s.cutaway)
  return (
    <TopPanel label="Walls">
      <div className="top-choices" role="group" aria-label="Walls">
        {WALLS.map(({ mode, name }) => (
          <OptionButton key={mode} selected={cutaway === mode} onClick={() => useUI.getState().setCutaway(mode)}>
            {name}
          </OptionButton>
        ))}
      </div>
      <p>C goes round them.</p>
    </TopPanel>
  )
}
