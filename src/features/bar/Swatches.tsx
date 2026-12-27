// v55 (SPEC v55 rule 44): a round swatch for each colour the thing has; it opens the picker of finish, colour and texture.
import { useEffect, useMemo } from 'react'
import type { AnyFinish, FinishPart } from '../../core/finishEdit'
import { resolveColor } from '../../core/finishes'
import { useHouse } from '../../core/store'
import { FinishPicker } from '../../hud/FinishPicker'
import { thumbUrl } from '../catalog/catalogList'
import { finishThumbnail, makeThumbnailsAhead } from '../finishes/thumbnails'
import type { BarThing } from './barThing'
import { coloursOf, type Colour } from './colours'
import { Popover } from './Popover'

/** The finish as its tile shows it, round: its texture, or its pattern over its colour. */
function Swatch({ part, finish }: { part: FinishPart; finish: AnyFinish }) {
  const pattern = finish.texture ? thumbUrl(finish.texture.id) : finishThumbnail(part.family, finish.kind)
  return (
    <span className="bar-swatch" data-texture={finish.texture ? true : undefined} style={{ background: resolveColor(finish.color) }}>
      {pattern ? <img src={pattern} alt="" /> : null}
    </span>
  )
}

function ColourButton({ colour: { menu, label, part } }: { colour: Colour }) {
  const finish = useHouse((s) => part.read(s.doc))
  if (!finish) return null
  return (
    <Popover menu={menu} kind="dialog" label={`Colour: ${label}`} className="bar-icon" width={336} face={<Swatch part={part} finish={finish} />}>
      <h3 className="bar-pop-title">{label}</h3>
      <FinishPicker parts={[{ key: menu, label, part }]} />
    </Popover>
  )
}

export function Swatches({ thing: { kind, id } }: { thing: BarThing }) {
  const doc = useHouse((s) => s.doc)
  const colours = useMemo(() => coloursOf(doc, { kind, id }), [doc, kind, id])
  // The tiles of the pickers these open, made while one looks at the bar.
  useEffect(() => makeThumbnailsAhead(colours.flatMap(({ part: { family, kinds } }) => kinds.map((finish) => [family, finish] as const))), [colours])
  if (colours.length === 0) return null
  return (
    <div className="bar-icons">
      {colours.map((colour) => (
        <ColourButton key={colour.menu} colour={colour} />
      ))}
    </div>
  )
}
