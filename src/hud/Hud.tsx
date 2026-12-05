import { ActionCluster } from './ActionCluster'
import './hud.css'
import { LevelPicker } from './LevelPicker'
import { OptionsCard } from './OptionsCard'
import { Toasts } from './Toasts'
import { Toolbar } from './Toolbar'

export function Hud() {
  return (
    <div className="hud">
      <ActionCluster />
      <LevelPicker />
      <OptionsCard />
      <Toasts />
      <Toolbar />
    </div>
  )
}
