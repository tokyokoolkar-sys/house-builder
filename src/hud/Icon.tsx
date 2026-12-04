import type { ReactNode } from 'react'

/**
 * An original line icon on a 24 px grid, one stroke weight. Decorative: the
 * button around it carries the name.
 */
export function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}
