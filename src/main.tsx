import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { COLOR_POP } from './core/constants'
import { initPersistence } from './core/save'

document.documentElement.style.setProperty('--pop', COLOR_POP)

// Before the first render, so the saved house is there from the first frame.
// localStorage is reached lazily because merely touching it can throw.
initPersistence({
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
