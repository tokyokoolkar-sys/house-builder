// v57: the ring round the framed picture and the faded ends of a long line, drawn once as the page begins, where nobody sees them. The
// browser makes a shader for each the first time it draws it, in a browser that had not shown it before: the ring held up the first
// strip by some 60 ms, one faded end the first long one by some 40, and both ends its first scrolling. It wears the strip's own
// classes, so that it changes with them.
import { useEffect, useState } from 'react'
import './bar.css'

/** pictures of the page it is there for: one is drawn a little after the page has it */
const PICTURES = 10
/** Once for the page: the way back from View mode needs none. */
let drawn = false

export function StripAhead() {
  const [there, setThere] = useState(!drawn)
  useEffect(() => {
    if (drawn) return
    let left = PICTURES
    let next = requestAnimationFrame(function look() {
      if (--left > 0) next = requestAnimationFrame(look)
      else {
        drawn = true
        setThere(false)
      }
    })
    return () => cancelAnimationFrame(next)
  }, [])
  if (!there) return null
  return (
    <div className="strip strip-ahead" aria-hidden="true" inert>
      <div className="side-view" data-after="">
        <div className="side-line">
          <button type="button" className="picture" aria-current="true" tabIndex={-1} />
        </div>
      </div>
      {/* The start's own fade needs none of its own after this one. */}
      <div className="side-view" data-before="" data-after="">
        <div className="side-line">
          <button type="button" className="picture" tabIndex={-1} />
        </div>
      </div>
    </div>
  )
}
