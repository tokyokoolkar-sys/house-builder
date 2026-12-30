// The Projects panel of the top bar (SPEC v22 P4, v57 rule 30): a new project or challenge, then each project with its last change, and Open,
// Rename, Duplicate and Delete, the open one marked; then the house as a file, and Clear the lot.
import { useRef, useState, type ChangeEvent } from 'react'
import { isLotEmpty } from '../core/bulldoze'
import { changedLabel, deleteQuestion, useProjects, type ProjectRow } from '../core/projects'
import { deleteOne, duplicateOne, exportDoc, importFile, newChallenge, newProject, openProject, renameOne } from '../core/save'
import { useHouse } from '../core/store'
import { startOnEmptyLot } from '../features/bar/firstRoom'
import { renameHandlers } from './renameField'
import { TopPanel } from './TopPanel'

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

const CLEAR_QUESTION = 'Clear the lot? Everything on every storey goes. Undo brings it back.'

function FileRow({ onClose }: { onClose: () => void }) {
  const lotEmpty = useHouse((s) => isLotEmpty(s.doc))
  const picker = useRef<HTMLInputElement>(null)
  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Cleared so that picking the same file again fires another change.
    event.target.value = ''
    if (!file) return
    void importFile(file).then((opened) => opened && startOnEmptyLot())
    onClose()
  }
  return (
    <div className="option-row top-file">
      <button type="button" className="option-button" title="Keep this house as a file, house.json" onClick={exportDoc}>
        Export
      </button>
      <button type="button" className="option-button" title="Open a house file, as a new project" onClick={() => picker.current?.click()}>
        Import
      </button>
      <button
        type="button"
        className="option-button"
        disabled={lotEmpty}
        onClick={() => {
          if (!window.confirm(CLEAR_QUESTION) || !useHouse.getState().clearLot()) return
          startOnEmptyLot()
          onClose()
        }}
      >
        Clear the lot
      </button>
      {lotEmpty ? <p className="top-why">The lot is empty</p> : null}
      <input ref={picker} type="file" accept=".json,application/json" onChange={onPick} hidden />
    </div>
  )
}

export function ProjectsPanel({ onClose }: { onClose: () => void }) {
  const projects = useProjects((s) => s.projects)
  const openId = useProjects((s) => s.openId)
  const [renaming, setRenaming] = useState<string | null>(null)
  // "changed" is read against the time the menu opened.
  const [now] = useState(() => Date.now())
  return (
    <TopPanel label="Projects">
      <div className="option-row">
        <button
          type="button"
          className="option-button"
          title="A new project on an empty lot"
          onClick={() => {
            if (!newProject()) return
            startOnEmptyLot()
            onClose()
          }}
        >
          New project
        </button>
        <button
          type="button"
          className="option-button"
          title="A new challenge: an empty lot with a street, a wind and a brief"
          onClick={() => {
            if (!newChallenge()) return
            startOnEmptyLot()
            onClose()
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
                  if (!openProject(row.id)) return
                  startOnEmptyLot()
                  onClose()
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
                disabled={projects.length <= 1}
                onClick={() => {
                  // Deleting the open one opens another.
                  if (window.confirm(deleteQuestion(row.name)) && deleteOne(row.id, row.name) && open) startOnEmptyLot()
                }}
              >
                Delete
              </button>
            </div>
            {projects.length <= 1 ? <p className="top-why">The last project cannot be deleted</p> : null}
          </div>
        )
      })}
      <FileRow onClose={onClose} />
    </TopPanel>
  )
}
