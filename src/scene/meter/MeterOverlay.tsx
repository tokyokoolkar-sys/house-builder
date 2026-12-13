// The meter's numbers in the corner (SPEC v21 rule 2): median / 95th percentile, CPU then GPU, and the GPU's name.
// Mounted only with `?fps`.
import { meterLines, useMeterStore } from './meterStore'

const BOX = {
  position: 'fixed',
  right: 8,
  bottom: 8,
  zIndex: 1000,
  pointerEvents: 'none',
  padding: '4px 6px',
  borderRadius: 4,
  background: 'rgba(0, 0, 0, 0.6)',
  color: '#fff',
  font: '12px/1.4 ui-monospace, Consolas, monospace',
  whiteSpace: 'pre',
} as const

export function MeterOverlay() {
  const report = useMeterStore((s) => s.report)
  const [first, second] = meterLines(report)
  return (
    <div aria-hidden="true" style={BOX}>
      {second ? `${first}\n${second}` : first}
    </div>
  )
}
