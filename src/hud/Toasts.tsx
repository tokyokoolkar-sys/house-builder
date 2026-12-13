import { useUI } from '../core/ui'
import { usePreparing } from '../scene/preparing'

export function Toasts() {
  const toasts = useUI((s) => s.toasts)
  const preparing = usePreparing((s) => s.preparing)
  // The live region stays mounted so screen readers hear what is added to it.
  return (
    <div className="toasts" role="status">
      {preparing && <p className="toast">Preparing the 3D view…</p>}
      {toasts.map((toast) => (
        <p key={toast.id} className="toast">
          {toast.message}
          {toast.action && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                toast.action?.run()
                // Used once, it goes.
                useUI.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== toast.id) }))
              }}
            >
              {toast.action.label}
            </button>
          )}
        </p>
      ))}
    </div>
  )
}
