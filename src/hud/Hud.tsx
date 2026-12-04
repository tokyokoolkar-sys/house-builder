import { ActionCluster } from './ActionCluster'
import './hud.css'
import { OptionsCard } from './OptionsCard'
import { Toasts } from './Toasts'
import { Toolbar } from './Toolbar'

export function Hud() {
  return (
    <div className="hud">
      <ActionCluster />
      <OptionsCard />
      <Toasts />
      <Toolbar />
    </div>
  )
}
