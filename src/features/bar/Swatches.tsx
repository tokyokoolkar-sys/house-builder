// v55 (SPEC v55 rule 44): a round swatch for each colour the thing has; it opens the picker of finish, colour and texture.
import { useEffect, useMemo } from 'react'
import type { AnyFinish, FinishPart } from '../../core/finishEdit'
import { resolveColor } from '../../core/finishes'
import { useHouse } from '../../core/store'
import { FinishPicker } from '../../hud/FinishPicker'
import { thumbUrl } from '../catalog/catalogList'
import { finishThumbnail, makeThumbnailsAhead } from '../finishes/thumbnails'
import { useBar } from './barState'
import type { BarThing } from './barThing'
import { coloursOf, type SharedColour } from './colours'
import { MIXED } from './mixed'
import { Popover } from './Popover'

/**
 * The finish as its tile shows it, round: its texture, or its pattern multiplied over its colour. The pattern is a background and no
 * picture over one: a picture that blends with what is under it wants a shader of the browser's own, and the first press on
 * a stair in a browser that had never made it waited 60 to 100 ms for that.
 */
function Swatch({ part, finish }: { part: FinishPart; finish: AnyFinish }) {
  const color = resolveColor(finish.color)
  if (finish.texture)
    return (
      <span className="bar-swatch" style={{ backgroundColor: color }}>
        <img src={thumbUrl(finish.texture.id)} alt="" />
      </span>
    )
  const pattern = finishThumbnail(part.family, finish.kind)
  return <span className="bar-swatch" style={{ backgroundColor: color, backgroundImage: pattern ? `url("${pattern}")` : undefined }} />
}

/** v57 (SPEC v57 rule 25): of several that differ: a half of the last one's colour and a half of one that is another. */
function MixedSwatch({ finish, parts }: { finish: AnyFinish; parts: readonly FinishPart[] }) {
  const own = resolveColor(finish.color)
  const other = useHouse((s) => parts.map((part) => part.read(s.doc)?.color).find((color) => color && resolveColor(color) !== own))
  return <span className="bar-swatch" style={{ backgroundImage: `linear-gradient(135deg, ${own} 50%, ${other ? resolveColor(other) : own} 50%)` }} />
}

function ColourButton({ colour: { menu, label, part, parts, sides } }: { colour: SharedColour }) {
  const finish = useHouse((s) => part.read(s.doc))
  const mixed = useHouse((s) => parts !== undefined && part.mixed?.(s.doc) === true)
  if (!finish) return null
  const face = mixed && parts ? <MixedSwatch finish={finish} parts={parts} /> : <Swatch part={part} finish={finish} />
  return (
    <Popover menu={menu} kind="dialog" label={`Colour: ${label}${mixed ? `, ${MIXED.toLowerCase()}` : ''}`} className="bar-icon" width={336} face={face}>
      <h3 className="bar-pop-title">{mixed ? `${label} · ${MIXED}` : label}</h3>
      {/* A wall's begins on the side one sees. */}
      {sides ? (
        <FinishPicker name="Side" first={sides.find(({ seen }) => seen)?.label} parts={sides.map((side) => ({ key: side.label, label: side.label, part: side.part }))} />
      ) : (
        <FinishPicker parts={[{ key: menu, label, part }]} />
      )}
    </Popover>
  )
}

export function Swatches({ thing }: { thing: BarThing }) {
  const doc = useHouse((s) => s.doc)
  const sides = useBar((s) => s.sides)
  const colours = useMemo(() => coloursOf(doc, thing, sides), [doc, thing, sides])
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
