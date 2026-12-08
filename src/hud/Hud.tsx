import { useUI } from '../core/ui'
import { SlicePicker } from '../features/view/SlicePicker'
import { ActionCluster } from './ActionCluster'
import './hud.css'
import { LevelPicker } from './LevelPicker'
import { OptionsCard } from './OptionsCard'
import { Toasts } from './Toasts'
import { Toolbar } from './Toolbar'

export function Hud() {
  const viewing = useUI((s) => s.viewing !== null)
  return (
    <div className="hud">
      <ActionCluster />
      {viewing ? <SlicePicker /> : <LevelPicker />}
      {viewing ? null : <OptionsCard />}
      <Toasts />
      {viewing ? null : <Toolbar />}
    </div>
  )
}
