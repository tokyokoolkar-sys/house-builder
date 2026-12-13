// v22 (SPEC v22 22c, I1): the active level's reference image, under everything, in Plan only. It is never picked, so it
// never blocks a click on the house; and the two clicks and the typed distance that scale it.
import { Html } from '@react-three/drei'
import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react'
import * as THREE from 'three'
import { useActiveLevel } from '../../core/levels'
import { clickSlop, tapAllowed } from '../../core/pointer'
import { useProjects } from '../../core/projects'
import { useToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { cancelScale, commitScale, loadRefImage, pickScalePoint, releaseRefImage, useRefImage, type RefImage } from './refImageStore'

/**
 * Metres above the level's base: over the automatic room floors (0.01) and drawn floors (0.02, FLOOR_Y), so a closed
 * room never hides the picture being traced; under the selected room's outline (0.035) and everything standing up.
 */
const LIFT = 0.03
const noRaycast = () => null

/** The picture, lying flat on the level, its top edge toward -z (up the screen in Plan). */
function ImagePlane({ image, base }: { image: RefImage; base: number }) {
  const { placement: p } = image
  const texture = useMemo(() => {
    const made = new THREE.TextureLoader().load(image.url)
    made.colorSpace = THREE.SRGBColorSpace
    return made
  }, [image.url])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <group position={[p.x, base + LIFT, p.z]} rotation={[0, THREE.MathUtils.degToRad(p.turn), 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast} renderOrder={-1}>
        <planeGeometry args={[image.width * p.metresPerPixel, image.height * p.metresPerPixel]} />
        <meshBasicMaterial map={texture} transparent opacity={p.opacity} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  )
}

/**
 * While the first or second point is wanted: a ground click is a point (not snapped to the house). The subscription
 * is exclusive, so the active tool hears none of the presses and clicks meanwhile (a Column tool would place columns).
 */
function ScalePicker({ base }: { base: number }) {
  useGroundPointer(
    base,
    {
      onClick: (point, event) => {
        if (event.delta > clickSlop() || !tapAllowed(event)) return
        pickScalePoint(point)
      },
    },
    true,
  )
  useToolKey('Escape', () => {
    cancelScale()
    return true
  })
  return null
}

/** The typed distance, shown over the midpoint of the two points. */
function ScaleField() {
  const [typed, setTyped] = useState('')
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      cancelScale()
    }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    commitScale(typed)
  }
  return (
    <form className="refimage-ask" onSubmit={submit}>
      <label>
        <span>Real distance (m)</span>
        <input autoFocus inputMode="decimal" value={typed} onChange={(event) => setTyped(event.target.value)} onKeyDown={onKeyDown} />
      </label>
    </form>
  )
}

function ScaleAsk({ base }: { base: number }) {
  const picking = useRefImage((s) => s.picking)
  if (!picking || picking.step !== 'distance') return null
  const { a, b } = picking
  return (
    <Html position={[(a.x + b.x) / 2, base + LIFT, (a.z + b.z) / 2]} center zIndexRange={[0, 0]}>
      <ScaleField />
    </Html>
  )
}

function RefImageView() {
  const image = useRefImage((s) => s.image)
  const picking = useRefImage((s) => s.picking)
  const plan = useUI((s) => s.cameraMode === 'plan')
  const { base } = useActiveLevel()
  if (!plan) return null
  return (
    <>
      {image && !image.placement.hidden ? <ImagePlane image={image} base={base} /> : null}
      {picking && picking.step !== 'distance' ? <ScalePicker base={base} /> : null}
      <ScaleAsk base={base} />
    </>
  )
}

/** Keeps the picture in step with the open project and the active level; leaving Plan ends a scale pick. */
function RefImageSync() {
  const projectId = useProjects((s) => s.openId)
  const levelId = useUI((s) => s.activeLevelId)
  const plan = useUI((s) => s.cameraMode === 'plan')
  useEffect(() => {
    void loadRefImage(projectId, levelId)
  }, [projectId, levelId])
  useEffect(() => {
    if (!plan) cancelScale()
  }, [plan])
  useEffect(() => () => releaseRefImage(), [])
  return null
}

export function RefImageLayers() {
  return (
    <>
      <RefImageSync />
      <RefImageView />
    </>
  )
}
