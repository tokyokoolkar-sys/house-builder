// The Projects menu the top bar's Projects button opens (SPEC v22 P4): New, then each project with its last change,
// and Open, Rename, Duplicate and Delete. The open project is marked.
import { useRef, useState } from 'react'
import { changedLabel, deleteQuestion, useProjects, type ProjectRow } from '../core/projects'
import { deleteOne, duplicateOne, newChallenge, newProject, openProject, renameOne } from '../core/save'
import { renameHandlers } from './renameField'

function RenameField({ row, onDone }: { row: ProjectRow; onDone: () => void }) {
  const cancelled = useRef(false)
  // Built when an event comes (a ref is read in event handlers only, never while rendering).
  const handlers = () => renameHandlers(cancelled, (value) => renameOne(row.id, value), onDone)
  return (
    <input
      className="project-name-field"
      aria-label={`New name for ${row.name}`}
      defaultValue={row.name}
      maxLength={80}
      autoFocus
      onBlur={(event) => handlers().onBlur(event)}
      onKeyDown={(event) => handlers().onKeyDown(event)}
    />
  )
}

export function ProjectsPanel({ onClose }: { onClose: () => void }) {
  const projects = useProjects((s) => s.projects)
  const openId = useProjects((s) => s.openId)
  const [renaming, setRenaming] = useState<string | null>(null)
  // "changed" is read against the time the menu opened.
  const [now] = useState(() => Date.now())
  return (
    <section className="blur-popover projects-popover level-card" aria-label="Projects" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
      <div className="option-row">
        <button
          type="button"
          className="option-button"
          title="A new project on an empty lot"
          onClick={() => {
            if (newProject()) onClose()
          }}
        >
          New
        </button>
        <button
          type="button"
          className="option-button"
          title="A new challenge: an empty lot with a street, a wind and a brief"
          onClick={() => {
            if (newChallenge()) onClose()
          }}
        >
          New challenge
        </button>
      </div>
      {projects.map((row) => {
        const open = row.id === openId
        return (
          <div key={row.id} className="project-row" aria-current={open ? 'true' : undefined}>
            <div className="project-line">
              {renaming === row.id ? (
                <RenameField row={row} onDone={() => setRenaming(null)} />
              ) : (
                <span className="project-name" title={row.name}>
                  {row.name}
                </span>
              )}
              <span className="project-changed">{open ? 'open' : changedLabel(row.changed, now)}</span>
            </div>
            <div className="option-row">
              <button
                type="button"
                className="option-button"
                aria-label={`Open ${row.name}`}
                aria-pressed={open}
                disabled={open}
                onClick={() => {
                  if (openProject(row.id)) onClose()
                }}
              >
                Open
              </button>
              <button type="button" className="option-button" aria-label={`Rename ${row.name}`} onClick={() => setRenaming(row.id)}>
                Rename
              </button>
              <button type="button" className="option-button" aria-label={`Duplicate ${row.name}`} onClick={() => duplicateOne(row.id)}>
                Duplicate
              </button>
              <button
                type="button"
                className="option-button"
                aria-label={`Delete ${row.name}`}
                title={projects.length <= 1 ? 'The last project cannot be deleted' : undefined}
                disabled={projects.length <= 1}
                onClick={() => {
                  if (window.confirm(deleteQuestion(row.name))) deleteOne(row.id, row.name)
                }}
              >
                Delete
              </button>
            </div>
          </div>
        )
      })}
    </section>
  )
}
