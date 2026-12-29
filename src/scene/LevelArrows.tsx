// The active level's height arrow (SPEC v7 Q2, Q6): while its card is open in the level picker, an up arrow at the
// level's wall tops over the middle of its walls (the lot's middle when it has none). Level height, through setLevelHeight.
import { useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import { LEVEL_HEIGHT_MAX, LEVEL_HEIGHT_MIN } from '../core/constants'
import { levelBase, levelHeight, levelHeightPlaceProblem, levelHeightProblem, setLevelHeight } from '../core/levels'
import { useHouse } from '../core/store'
import type { Id } from '../core/types'
import { useUI } from '../core/ui'
import { useLevelCard } from '../hud/levelCardStore'
import { ArrowHandle } from './ArrowHandle'
import { METRE_STEPS } from './arrowMath'
import { levelCentre, rayMeets } from './levelArrowMath'
import { sizeText } from './typedSize'

/**
 * The picker closes its card on a press elsewhere, and a press on this arrow lands on the canvas. This marks the
 * arrow held for the length of such a press, before the picker's own listener on the document hears it.
 */
function useHoldCard() {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    const canvas = gl.domElement
    const press = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect()
      const ndc = { x: ((event.clientX - box.left) / box.width) * 2 - 1, y: -(((event.clientY - box.top) / box.height) * 2 - 1) }
      if (rayMeets(scene, camera, ndc, 'arrow:level')) useLevelCard.setState({ held: true })
    }
    const release = () => useLevelCard.setState({ held: false })
    canvas.addEventListener('pointerdown', press)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      canvas.removeEventListener('pointerdown', press)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      release()
    }
  }, [gl, scene, camera])
}

function Arrow({ levelId }: { levelId: Id }) {
  const doc = useHouse((s) => s.doc)
  const [draft, setDraft] = useState<number | null>(null)
  useHoldCard()
  const height = levelHeight(doc, levelId)
  const centre = levelCentre(doc, levelId)
  return (
    <ArrowHandle
      name="level"
      at={{ x: centre.x, y: levelBase(doc, levelId) + (draft ?? height), z: centre.z }}
      direction={{ x: 0, y: 1, z: 0 }}
      value={height}
      rule={{ min: LEVEL_HEIGHT_MIN, max: LEVEL_HEIGHT_MAX, ...METRE_STEPS }}
      format={sizeText}
      onDrag={(value) => {
        const doc = useHouse.getState().doc
        // v13: a level with a base of its own above may not end up inside this one (rule 6).
        const problem = levelHeightProblem(doc, levelId, value) ?? levelHeightPlaceProblem(doc, levelId, value)
        if (problem) return problem
        setDraft(value)
      }}
      onEnd={(value) => {
        setDraft(null)
        if (value !== null) setLevelHeight(levelId, value)
      }}
      label="Change level height"
      number={{ word: 'Wall height' }}
    />
  )
}

/** Shown while the active level's card is open, whatever the tool. */
export function LevelArrows() {
  const levelId = useUI((s) => s.activeLevelId)
  const open = useLevelCard((s) => s.open)
  return open?.panel === 'card' && open.levelId === levelId ? <Arrow key={levelId} levelId={levelId} /> : null
}
