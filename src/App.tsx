import { useKeyboardShortcuts } from './core/keyboard'
import { Hud } from './hud/Hud'
import { Scene } from './scene/Scene'

export function App() {
  useKeyboardShortcuts()
  return (
    <main className="app">
      <h1 className="visually-hidden">House Builder</h1>
      <Scene />
      <Hud />
    </main>
  )
}
