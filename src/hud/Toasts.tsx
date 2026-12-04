import { useUI } from '../core/ui'

export function Toasts() {
  const toasts = useUI((s) => s.toasts)
  // The live region stays mounted so screen readers hear what is added to it.
  return (
    <div className="toasts" role="status">
      {toasts.map((toast) => (
        <p key={toast.id} className="toast">
          {toast.message}
        </p>
      ))}
    </div>
  )
}
