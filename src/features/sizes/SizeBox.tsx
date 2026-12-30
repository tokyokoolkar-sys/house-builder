// The size being typed, in a small pill by the drawing's end (SPEC v14 rule 11).
import type { Vec2 } from '../../core/types'
import { SceneLabel } from '../../scene/SceneLabel'
import { LABEL_LIFT } from '../walls/label'
import { useTypedSizeStore } from './sizeStore'

/** `y` is the height the drawing is at; the pill floats above it. Shown only while a size is typed. */
export function SizeBox({ at, y }: { at: Vec2; y: number }) {
  const text = useTypedSizeStore((s) => s.text)
  if (!text) return null
  return <SceneLabel at={[at.x, y + LABEL_LIFT, at.z]}>{text}</SceneLabel>
}
