// v55 (SPEC v55 rules 36, 38 and 43): one of the pictures (pictures.ts), in the strip or small in the bar.
import { useState } from 'react'
import { pictureUrl } from './pictures'

/** Its ground stays when a picture does not come, and the name beside it is shown on that (bar.css), never a broken sign. */
export function Look({ file }: { file: string | null }) {
  const [missing, setMissing] = useState<string | null>(null)
  return (
    <span className="look" data-missing={file !== null && missing === file ? true : undefined}>
      {file === null ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <circle cx="12" cy="12" r="6.5" />
          <path d="m7.4 16.6 9.2-9.2" />
        </svg>
      ) : missing === file ? null : (
        <img src={pictureUrl(file)} alt="" draggable={false} decoding="async" onError={() => setMissing(file)} />
      )}
    </span>
  )
}
