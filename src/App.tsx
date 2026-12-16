import { useKeyboardShortcuts, useRightClick } from './core/keyboard'
import { CellEditor } from './features/facade/editor/CellEditor'
import { Hud } from './hud/Hud'
import { MeterOverlay } from './scene/meter/MeterOverlay'
import { meterRequested } from './scene/meter/meterStore'
import { refParams } from './scene/refMode'
import { Scene } from './scene/Scene'

export function App() {
  useKeyboardShortcuts()
  useRightClick()
  return (
    <main className="app">
      <h1 className="visually-hidden">House Builder</h1>
      <Scene />
      {refParams() ? null : <Hud />}
      {meterRequested() ? <MeterOverlay /> : null}
      <CellEditor />
    </main>
  )
}
