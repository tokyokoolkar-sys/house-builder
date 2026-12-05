// The little cream pill that says how big the thing under the pointer is.
import type { CSSProperties } from 'react'

/** how far above the wall's top it floats */
export const LABEL_LIFT = 0.35

export const labelStyle: CSSProperties = {
  pointerEvents: 'none',
  whiteSpace: 'nowrap',
  padding: '4px 10px',
  borderRadius: 999,
  background: 'var(--cream)',
  color: 'var(--ink)',
  boxShadow: 'var(--shadow)',
  fontSize: 13,
  fontWeight: 600,
  fontVariantNumeric: 'tabular-nums',
}

/** "4 m", "4.24 m": two decimals at most, trailing zeros dropped. */
export const formatMetres = (metres: number): string => `${Number(metres.toFixed(2))} m`
