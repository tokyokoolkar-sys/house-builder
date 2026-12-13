import { Canvas } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type { Group } from 'three'
import { useUI } from '../core/ui'
import { ViewLock } from '../features/view/ViewLock'
import { allFeatures } from '../hud/tools'
import { CameraRig } from './CameraRig'
import { START_POSITION } from './cameraView'
import { Diorama, FloatShadow } from './Diorama'
import { Effects } from './Effects'
import { Grid } from './Grid'
import { GroupLayer } from './GroupLayer'
import { PlacingLayer } from './PlacingLayer'
import { refParams } from './refMode'
import { GroundCatcher } from './GroundCatcher'
import { LevelArrows } from './LevelArrows'
import { Lights } from './Lights'
import { PointerTracker } from './PointerTracker'
import { TouchGuard } from './TouchGuard'
import { radialTexture } from './textures'
import { Meter } from './meter/Meter'
import { meterRequested } from './meter/meterStore'

/** A warm studio backdrop with no horizon line. */
function Backdrop() {
  const texture = useMemo(() => radialTexture('#fbf3e4', '#e3cdac'), [])
  return <primitive attach="background" object={texture} />
}

/** Hidden by the grid button (G) and in view mode; snapping does not depend on it (SPEC v8.1 Q3). */
function ShownGrid() {
  const shown = useUI((s) => s.gridShown && !s.viewing)
  return shown ? <Grid /> : null
}

/**
 * The level arrow, the group gestures, and placing and double-click listen to the page rather than to
 * meshes, so ViewLock cannot silence them: view mode takes them out.
 */
function EditingLayers() {
  const viewing = useUI((s) => s.viewing !== null)
  return viewing ? null : (
    <>
      <LevelArrows />
      <GroupLayer />
      <PlacingLayer />
    </>
  )
}

export function Scene() {
  const content = useRef<Group>(null)
  return (
    <Canvas
      className="scene-canvas"
      // 'percentage' is PCFShadowMap, which three softens with shadow.radius.
      shadows="percentage"
      dpr={[1, 1.75]}
      camera={{ position: START_POSITION, fov: 35, near: 0.5, far: 250 }}
      gl={{ antialias: false }}
      role="region"
      aria-label="3D view of the building lot"
    >
      <Backdrop />
      <Lights />
      <CameraRig />
      <GroundCatcher />
      <FloatShadow />
      <group ref={content}>
        <Diorama />
        {/* Keyed by place: the list is fixed, and a feature may have no tool of its own (voids). */}
        {allFeatures.map(({ Layer }, index) => (
          <Layer key={index} />
        ))}
      </group>
      {/* The build grid is a tool aid; reference pictures show the house alone. */}
      {refParams() ? null : <ShownGrid />}
      <EditingLayers />
      <ViewLock />
      <PointerTracker content={content} />
      <TouchGuard />
      {meterRequested() ? <Meter /> : null}
      <Effects />
    </Canvas>
  )
}
