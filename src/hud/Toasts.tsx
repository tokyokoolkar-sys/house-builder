import { useUI } from '../core/ui'

export function Toasts() {
  const toasts = useUI((s) => s.toasts)
  // The live region stays mounted so screen readers hear what is added to it.
  return (
    <div className="toasts" role="status">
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
