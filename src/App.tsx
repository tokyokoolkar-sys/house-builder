import { useKeyboardShortcuts, useRightClick } from './core/keyboard'
import { Hud } from './hud/Hud'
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
    </main>
  )
}
