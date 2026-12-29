// v57 (SPEC v57 rule 8): the picture of a saved part in the strip, drawn from above from its own data (partPlan).
import { memo, useMemo } from 'react'
import { boxOf, clipOutlines, openingOutlines, type Outline } from './partPlan'
import { readPart, useParts, type Part } from './parts'

const cm = (v: number) => Math.round(v * 100) / 100
const pathOf = ({ points, open }: Outline) => `M${points.map(({ x, z }) => `${cm(x)} ${cm(z)}`).join('L')}${open ? '' : 'Z'}`

const Plan = memo(function Plan({ part }: { part: Part }) {
  const plan = useMemo(() => {
    const held = readPart(part)
    const outlines = !held ? [] : 'opening' in held ? openingOutlines(held.opening) : clipOutlines(held.clip)
    return { outlines, box: boxOf(outlines) }
  }, [part])
  if (!plan.box) return null
  return (
    <svg className="part-plan" viewBox={plan.box.map(cm).join(' ')} aria-hidden="true">
      {plan.outlines.map((outline, i) => (
        <path key={i} d={pathOf(outline)} fill={outline.open ? 'none' : outline.fill} fillOpacity={outline.through ? 0.45 : undefined} />
      ))}
    </svg>
  )
})

export function PartPicture({ look }: { look: string }) {
  const part = useParts((s) => s.parts.find(({ id }) => id === look))
  return part ? <Plan part={part} /> : null
}
