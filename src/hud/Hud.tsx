import { useEffect } from 'react'
import { useUI } from '../core/ui'
import { SlicePicker } from '../features/view/SlicePicker'
import { TexturePanel } from '../features/catalog/TexturePanel'
import { ChallengeBrief } from '../features/sitediagram/ChallengeBrief'
import { measured } from '../features/bar/barLayout'
import { BarKeys } from '../features/bar/BarKeys'
import { startOnEmptyLot } from '../features/bar/firstRoom'
import { More } from '../features/bar/More'
import { SelectionBar } from '../features/bar/SelectionBar'
import { Strip } from '../features/bar/Strip'
import { StripAhead } from '../features/bar/StripAhead'
import { WidePanel } from '../features/bar/WidePanel'
import { ElevationArrows } from './ElevationArrows'
import './hud.css'
import { HandleNumbers } from './HandleNumbers'
import { LevelPicker } from './LevelPicker'
import { Toasts } from './Toasts'
import { Toolbar } from './Toolbar'
import { TopBar } from './TopBar'
import { WalkHud } from './WalkHud'

const hud = measured('hud')

export function Hud() {
  const viewing = useUI((s) => s.viewing !== null)
  useEffect(startOnEmptyLot, [])
  return (
    <div className="hud" ref={hud}>
      <TopBar />
      {viewing ? <SlicePicker /> : <LevelPicker />}
      <BarKeys />
      {viewing ? null : <SelectionBar />}
      {viewing ? null : <HandleNumbers />}
      {viewing ? null : <StripAhead />}
      {viewing ? null : <Strip />}
      {viewing ? null : <More />}
      {viewing ? null : <WidePanel />}
      {viewing ? null : <TexturePanel />}
      <ElevationArrows />
      <WalkHud />
      <Toasts />
      {viewing ? null : <ChallengeBrief />}
      {viewing ? null : <Toolbar />}
    </div>
  )
}
