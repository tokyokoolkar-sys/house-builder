// View mode's stand-in for the level picker: the same stack, where a click picks the highest level shown.
import { useShallow } from 'zustand/react/shallow'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { setViewSlice } from './view'

export function SlicePicker() {
  const ids = useHouse(useShallow((s) => s.doc.levels.map((level) => level.id)))
  const slice = useUI((s) => s.viewing?.slice)
  return (
    <div className="level-picker">
      <nav className="level-stack glass" aria-label="Levels shown">
        {ids
          .map((id, index) => {
            const name = index === 0 ? 'Ground' : `Level ${index}`
            return (
              <button
                key={id}
                type="button"
                className="icon-button level-button"
                aria-label={name}
                aria-pressed={id === slice}
                title={`Show up to ${name} (PageUp / PageDown)`}
                onClick={() => setViewSlice(id)}
              >
                {index === 0 ? 'G' : index}
              </button>
            )
          })
          .reverse()}
      </nav>
    </div>
  )
}
