import { useUI } from '../core/ui'
import { SlicePicker } from '../features/view/SlicePicker'
import { ActionCluster } from './ActionCluster'
import { TexturePanel } from '../features/catalog/TexturePanel'
import { ChallengeBrief } from '../features/sitediagram/ChallengeBrief'
import { ElevationArrows } from './ElevationArrows'
import './hud.css'
import { LevelPicker } from './LevelPicker'
import { OptionsCard } from './OptionsCard'
import { Toasts } from './Toasts'
import { Toolbar } from './Toolbar'
import { WalkHud } from './WalkHud'

export function Hud() {
  const viewing = useUI((s) => s.viewing !== null)
  return (
    <div className="hud">
      <ActionCluster />
      {viewing ? <SlicePicker /> : <LevelPicker />}
      {viewing ? null : <OptionsCard />}
      {viewing ? null : <TexturePanel />}
      <ElevationArrows />
      <WalkHud />
      <Toasts />
      {viewing ? null : <ChallengeBrief />}
      {viewing ? null : <Toolbar />}
    </div>
  )
}
