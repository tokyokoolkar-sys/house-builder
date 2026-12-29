import { useUI } from '../core/ui'
import { SlicePicker } from '../features/view/SlicePicker'
import { ActionCluster } from './ActionCluster'
import { TexturePanel } from '../features/catalog/TexturePanel'
import { ChallengeBrief } from '../features/sitediagram/ChallengeBrief'
import { measured } from '../features/bar/barLayout'
import { BarKeys } from '../features/bar/BarKeys'
import { More } from '../features/bar/More'
import { SelectionBar } from '../features/bar/SelectionBar'
import { Strip } from '../features/bar/Strip'
import { WidePanel } from '../features/bar/WidePanel'
import { ElevationArrows } from './ElevationArrows'
import './hud.css'
import { HandleNumbers } from './HandleNumbers'
import { LevelPicker } from './LevelPicker'
import { OptionsCard } from './OptionsCard'
import { Toasts } from './Toasts'
import { Toolbar } from './Toolbar'
import { WalkHud } from './WalkHud'

const hud = measured('hud')

export function Hud() {
  const viewing = useUI((s) => s.viewing !== null)
  return (
    <div className="hud" ref={hud}>
      <ActionCluster />
      {viewing ? <SlicePicker /> : <LevelPicker />}
      <BarKeys />
      {viewing ? null : <SelectionBar />}
      {viewing ? null : <HandleNumbers />}
      {viewing ? null : <OptionsCard />}
      {viewing ? null : <Strip />}
      {viewing ? null : <More />}
      {viewing ? null : <WidePanel />}
      {viewing ? null : <TexturePanel />}
      <ElevationArrows />
      <WalkHud />
      <Toasts />
      {viewing ? null : <ChallengeBrief />}
      {viewing ? null : <Toolbar />}
    </div>
  )
}
