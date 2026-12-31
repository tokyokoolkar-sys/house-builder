// v55 (SPEC v55 rules 36 to 45): a railing in the bar, the strip and More.
import { railingToolPart, railingToolRailPart, type FinishPart } from '../../../core/finishEdit'
import { STYLE_COLOURS, styledRailing } from '../../../core/stairStyles'
import { DRAFT_BUTTONS } from '../../../hud/draftKeys'
import { followerOfSelection } from '../../follow/group'
import { useRailingDraft } from '../../railings/railingDraft'
import { RAILING_REACHES, type RailingReach } from '../../railings/railingEdges'
import { setRailingLook, STAYS_SCREEN } from '../../railings/railingEdit'
import { isStyle, lookOf, RAILING_LOOKS, withLook, type RailingLook } from '../../railings/railingLook'
import { RailingAhead } from '../../railings/RailingAhead'
import { pickedLook, useRailingSettings } from '../../railings/railingSettings'
import { screenPictures, screenSorts } from '../../railings/screen/screenAhead'
import { SolidBody } from '../../railings/SolidBody'
import { StyledPlacedRailing } from '../../stairStyles/StyledStair'
import { useBar } from '../barState'
import { RAILING_PICTURES } from '../pictures'
import { RailingMore, ScreenPattern } from '../RailingMore'
import type { Colour, KindFile } from './record'

/** A railing's: its handrail and its frame in a style, one in Plain. */
export const railingColours = (styled: boolean, frame: FinishPart, rail: FinishPart): Colour[] =>
  styled
    ? [
        { menu: 'wood', label: 'Handrail', part: rail },
        { menu: 'frame', label: 'Frame', part: frame },
      ]
    : [{ menu: 'frame', label: 'Railing', part: frame }]

const HOW: Record<RailingReach, string> = {
  edge: 'Click an edge for all of it, drag one straight piece, or click point after point; Done finishes.',
  round: 'Click an edge of a floor or a flat roof: every free edge of it gets its railing.',
  corners: 'Click point after point, or drag one straight piece; Done finishes.',
}
const useHow = () => HOW[(useBar((s) => s.choice) as RailingReach | null) ?? 'edge']

const NO_BUTTONS = [] as const

export const railing: KindFile = {
  thing: {
    kind: 'railing',
    nouns: () => ({ one: 'railing', many: 'railings' }),
    pictures: {
      all: () => RAILING_PICTURES,
      of: (doc, id) => (Object.hasOwn(doc.railings, id) ? lookOf(doc.railings[id]) : null),
      pick: (ids, look) => setRailingLook(ids, look as RailingLook),
      bound: (doc, id) => (followerOfSelection(doc, { kind: 'railing', id }) ? STAYS_SCREEN : null),
      ahead: {
        // Of the Plain ones those with a sort of mesh that no style has; most are drawn with what the styles are.
        looks: [...Object.keys(STYLE_COLOURS), 'plain-solid', 'plain-screen'],
        draw(doc, id, look) {
          const own = doc.railings[id]
          if (!own) return null
          if (look === 'plain-solid') return <SolidBody doc={doc} railing={withLook(own, look)} />
          return isStyle(look) ? <StyledPlacedRailing railing={styledRailing(own, look)} style={look} pickable={false} /> : null
        },
        // A Screen's pattern is cut long after it is asked for: a mesh of each sort of its own stands in for it.
        late(doc, id) {
          const own = doc.railings[id]
          if (!own) return null
          const screen = withLook(own, 'plain-screen')
          return { look: 'plain-screen', begin: (newOrClassic, done) => screenPictures(screen, newOrClassic, done), sorts: (newOrClassic) => screenSorts(screen, newOrClassic) }
        },
      },
    },
    // None for a screen: its pattern has colours of its own.
    colours(doc, id) {
      const own = Object.hasOwn(doc.railings, id) ? doc.railings[id] : undefined
      return own && own.kind !== 'screen' ? railingColours(own.style !== undefined, railingToolPart(id), railingToolRailPart(id)) : []
    },
    More: RailingMore,
    wide: { title: () => 'Pattern', Body: ({ id }) => <ScreenPattern id={id} /> },
  },
  parts: [
    {
      id: 'railing',
      places: ['railing'],
      First: ({ look }) => (look === null ? null : <RailingAhead look={look as RailingLook} />),
      // Garden's fences with them.
      ahead: RAILING_LOOKS.map((look) => () => <RailingAhead look={look} />),
      strip: {
        noun: 'railing',
        how: HOW.edge,
        useHow,
        pictures: RAILING_PICTURES,
        useLook: () => useRailingSettings((s) => s.look),
        pick: (look) => useRailingSettings.setState((settings) => pickedLook(settings, look as RailingLook)),
        choices: RAILING_REACHES,
      },
      useKeys: () => (useRailingDraft((s) => s.points.length > 0) ? DRAFT_BUTTONS : NO_BUTTONS),
      begun: () => useRailingDraft.getState().points.length > 0,
    },
  ],
}
