// v40 (SPEC v40 rule 8): the "Poly Haven textures" panel, beside the card whose Texture row opened it. A search field,
// category chips, and a grid of thumbnails each loaded only once scrolled into view. Picking closes it (a pick beyond
// the cap toasts and leaves it open); Escape and × close it.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { measured } from '../bar/barLayout'
import { CAP_TOAST, meanHex, textureIds } from './catalogRules'
import { loadCatalog, thumbUrl, type CatalogEntry } from './catalogList'
import { closeTextureChooser, keyStaysInPanel, returnFocus, useTextureChooser, type TextureChooser } from './textureChooser'
import { chipsFor, openingChip, shownEntries } from './panelFilter'
import { useCatalogList } from './useCatalogList'
import './texture.css'

const NO_ENTRIES: readonly CatalogEntry[] = []

/**
 * One observer for the grid: a thumbnail gets its src once it comes within 200 px of the grid's view. The grid's ref
 * makes the observer when the grid is on the page (after the list has come), its thumbnails' refs having run first.
 */
function useLazyThumbs() {
  const observer = useRef<IntersectionObserver | null>(null)
  const waiting = useRef(new Set<HTMLImageElement>())
  const gridRef = useCallback((element: HTMLDivElement | null) => {
    if (!element || typeof IntersectionObserver === 'undefined') return
    const list = waiting.current
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const img = entry.target as HTMLImageElement
          if (img.dataset.src) img.src = img.dataset.src
          seen.unobserve(img)
          list.delete(img)
        }
      },
      { root: element, rootMargin: '200px' },
    )
    observer.current = seen
    for (const img of list) seen.observe(img)
    return () => {
      seen.disconnect()
      observer.current = null
    }
  }, [])
  // One function for every render: a new one would detach and attach every thumbnail at each keystroke.
  const thumbRef = useCallback((img: HTMLImageElement | null) => {
    if (!img || img.src) return
    const list = waiting.current
    list.add(img)
    observer.current?.observe(img)
    return () => {
      list.delete(img)
      observer.current?.unobserve(img)
    }
  }, [])
  return { gridRef, thumbRef }
}

function Panel({ chooser }: { chooser: TextureChooser }) {
  const list = useCatalogList()
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const usedKey = useHouse((s) => textureIds(s.doc).join(' '))
  // What the target wears now: a card's part (in the house) or (v41) the brush (in its own store).
  const currentId = useSyncExternalStore(chooser.current.subscribe, chooser.current.get)
  const grid = useRef<HTMLDivElement | null>(null)
  const chipRow = useRef<HTMLDivElement>(null)
  const section = useRef<HTMLElement>(null)
  const { gridRef, thumbRef } = useLazyThumbs()
  // One function for every render, or the observer would be made again at each keystroke.
  const gridElement = useCallback(
    (element: HTMLDivElement | null) => {
      grid.current = element
      return gridRef(element)
    },
    [gridRef],
  )

  // Asked once; again only from "Try again".
  useEffect(() => {
    if (list || failed) return
    let live = true
    loadCatalog().catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [list, failed])

  const entries = useMemo(() => (list ? [...list.values()] : NO_ENTRIES), [list])
  const used = useMemo(() => (usedKey ? usedKey.split(' ') : []), [usedKey])
  const chips = useMemo(() => chipsFor(entries, used), [entries, used])
  const chip = picked && chips.some((c) => c.key === picked) ? picked : openingChip(chooser.family, chips)
  const shown = useMemo(() => shownEntries(entries, chip, query, used), [entries, chip, query, used])

  // A new chip or search starts the grid at its top.
  useEffect(() => {
    grid.current?.scrollTo?.({ top: 0 })
  }, [chip, query])
  // Beside the card that opened it, before it is first painted.
  useLayoutEffect(() => {
    const [opener, own] = [chooser.opener(), section.current]
    const card = opener?.closest('.options-card, .level-card')
    if (!own) return
    // v57 (SPEC v57 rule 12): out of the strip's head it opens over its button (bar.css has it stand on the strip).
    if (!card && opener?.closest('.strip')) {
      const room = document.documentElement.clientWidth - own.offsetWidth - 16
      own.style.setProperty('--beside', `${Math.round(Math.max(16, Math.min(opener.getBoundingClientRect().left, room)))}px`)
    }
    if (!card) return
    const { left, right } = card.getBoundingClientRect()
    // v57: one at the right edge has its room on the other side.
    const at = card.matches('.bar-wide') ? Math.max(16, left - 12 - own.offsetWidth) : right + 12
    own.style.setProperty('--beside', `${Math.round(at)}px`)
  }, [chooser])
  // v57 (SPEC v57 rule 15): the numbers in the scene keep clear of it.
  useEffect(() => measured('textures')(section.current), [])
  // The chip it opens on, in view in its row (Wall is the fifth).
  useEffect(() => {
    chipRow.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [list, chip])

  const pick = (entry: CatalogEntry) => {
    if (chooser.pick(entry) === 'full') {
      useUI.getState().toast(CAP_TOAST)
      return
    }
    closeTextureChooser()
  }

  return (
    <section
      ref={section}
      className="texture-panel"
      role="dialog"
      aria-label="Poly Haven textures"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          closeTextureChooser()
        } else if (keyStaysInPanel(event)) event.stopPropagation()
      }}
    >
      <header className="texture-panel-head">
        <h2>Poly Haven textures</h2>
        <button type="button" className="option-button texture-close" aria-label="Close" title="Close (Esc)" onClick={() => closeTextureChooser()}>
          ×
        </button>
      </header>
      <input
        className="texture-search"
        type="search"
        aria-label="Search textures"
        placeholder="Search"
        autoFocus
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {list ? (
        <>
          <div className="texture-chips" role="group" aria-label="Category" ref={chipRow}>
            {chips.map((c) => (
              <button key={c.key} type="button" className="option-button texture-chip" aria-pressed={c.key === chip} onClick={() => setPicked(c.key)}>
                {c.label}
                <span className="texture-chip-count">{c.count}</span>
              </button>
            ))}
          </div>
          <div className="texture-grid" ref={gridElement}>
            {shown.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="texture-tile"
                aria-pressed={entry.id === currentId}
                title={entry.name}
                onClick={() => pick(entry)}
              >
                <span className="texture-tile-face" style={{ background: meanHex(entry.mean) }}>
                  <img ref={thumbRef} data-src={thumbUrl(entry.id)} alt="" width={128} height={128} decoding="async" />
                </span>
                <span className="texture-tile-name">{entry.name}</span>
              </button>
            ))}
            {shown.length === 0 ? <p className="texture-empty">No textures match.</p> : null}
          </div>
        </>
      ) : failed ? (
        <div className="texture-empty">
          <p>The list could not be loaded.</p>
          <button type="button" className="option-button" onClick={() => setFailed(false)}>
            Try again
          </button>
        </div>
      ) : (
        <p className="texture-empty">Loading the list…</p>
      )}
    </section>
  )
}

/** Mounted once in the HUD: the panel, while a Texture row has it open. */
export function TexturePanel() {
  const chooser = useTextureChooser((s) => s.open)
  // Once a close has rendered (and a pick has re-rendered the row), focus goes back to the row's button.
  useEffect(() => {
    if (!chooser) returnFocus()
  }, [chooser])
  return chooser ? <Panel key={chooser.owner} chooser={chooser} /> : null
}
