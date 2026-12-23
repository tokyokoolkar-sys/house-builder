import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { settleRendererChoice } from './scene/renderer'
import { COLOR_POP } from './core/constants'
import { initPersistence, parseDoc } from './core/save'
import { initPointerKind } from './core/pointer'
import { useHouse } from './core/store'
import { startAtmosphere } from './core/atmosphere'
import { startMoods } from './core/sunSettings'
import { useUI } from './core/ui'
import { readRefParams, setRefParams } from './scene/refMode'

document.documentElement.style.setProperty('--pop', COLOR_POP)

// Reference houses (SPEC v8 Q2), dev only: the house comes from a file and is never saved, so the
// user's own house in localStorage is never touched. Persistence is not even started.
const ref = import.meta.env.DEV ? readRefParams(location.search) : null
setRefParams(ref)
// Every press notes its pointer kind, reference houses included (SPEC v20 20c).
initPointerKind()
if (ref) {
  useUI.setState({ focusBlur: false })
  void loadReference(ref.name)
} else {
  // Before the first render, so the saved house is there from the first frame.
  // localStorage is reached lazily because merely touching it can throw.
  // sessionStorage holds the project this tab has open (SPEC v22 P3).
  initPersistence(
    {
      getItem: (key) => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
      removeItem: (key) => localStorage.removeItem(key),
      keys: () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((key) => key !== null),
    },
    {
      getItem: (key) => sessionStorage.getItem(key),
      setItem: (key, value) => sessionStorage.setItem(key, value),
    },
  )
  startMoods()
  startAtmosphere()
}

async function loadReference(name: string): Promise<void> {
  // The user's own house lives in reference/local/ (git-ignored); the shared ones in reference/.
  for (const path of [`/reference/${name}.json`, `/reference/local/${name}.json`]) {
    const response = await fetch(path)
    if (!response.ok || !response.headers.get('content-type')?.includes('json')) continue
    const doc = parseDoc(await response.text())
    if (doc instanceof Error) break
    useHouse.getState().load(doc)
    // Levels above the active one are hidden, so the top level is active: the whole house shows.
    useUI.getState().setActiveLevel(doc.levels[doc.levels.length - 1].id)
    return
  }
  useUI.getState().toast(`Reference house "${name}" could not be read`)
}

// The app's modules read the renderer choice when they load (Scene.tsx, lines/Line.tsx), so it is settled first, and
// App is imported only then.
void start()

async function start(): Promise<void> {
  await settleRendererChoice()
  const { App } = await import('./App')
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
