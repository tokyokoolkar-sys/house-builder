// View mode's stand-in for the storeys: the same names, where a click picks the highest one shown.
import { useShallow } from 'zustand/react/shallow'
import { storeyName } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { setViewSlice } from './view'
import '../../hud/topBar.css'

export function SlicePicker() {
  const ids = useHouse(useShallow((s) => s.doc.levels.map((level) => level.id)))
  const slice = useUI((s) => s.viewing?.slice)
  return (
    <div className="level-picker">
      <nav className="level-stack" aria-label="Storeys shown">
        {ids
          .map((id, index) => {
            const name = storeyName(index)
            return (
              <button
                key={id}
                type="button"
                className="level-button"
                aria-pressed={id === slice}
                title={`Show up to ${name} (PageUp / PageDown)`}
                onClick={() => setViewSlice(id)}
              >
                {name}
              </button>
            )
          })
          .reverse()}
      </nav>
    </div>
  )
}
