import { AlertTriangle, Speaker, Upload, X } from 'lucide-react'
import { useRef } from 'react'
import type { SpeakerModel } from '../model/library'

interface Props {
  models: readonly SpeakerModel[]
  /** The model new speakers will use. */
  chosenId: string
  onChoose: (id: string) => void
  onImportFile: (file: File) => void
  importMessage: { kind: 'ok'; text: string } | { kind: 'error'; errors: string[] } | null
  onDismissMessage: () => void
}

/** The list of speaker models, and the button to import more from a JSON file. */
export function LibraryPanel({
  models,
  chosenId,
  onChoose,
  onImportFile,
  importMessage,
  onDismissMessage,
}: Props) {
  const fileInput = useRef<HTMLInputElement>(null)

  return (
    <section className="panel">
      <h2>Speaker library</h2>
      <ul className="library-list">
        {models.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              className={`library-item${m.id === chosenId ? ' is-chosen' : ''}`}
              aria-pressed={m.id === chosenId}
              onClick={() => onChoose(m.id)}
            >
              <Speaker size={20} aria-hidden="true" />
              <span>
                <strong>
                  {m.manufacturer} {m.model}
                </strong>
                {m.description && <span className="library-detail">{m.description}</span>}
                <span className="library-detail">
                  {m.sensitivityDb} dB, {m.powerContinuousW} W
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="hint">The highlighted model is used for new speakers.</p>

      <button type="button" className="button" onClick={() => fileInput.current?.click()}>
        <Upload size={16} aria-hidden="true" /> Import speaker data
      </button>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onImportFile(file)
          e.target.value = '' // allow picking the same file again after fixing it
        }}
      />

      {importMessage && (
        <div
          className={`message ${importMessage.kind === 'error' ? 'message-error' : 'message-ok'}`}
          role={importMessage.kind === 'error' ? 'alert' : 'status'}
        >
          <button
            type="button"
            className="icon-button"
            aria-label="Dismiss message"
            onClick={onDismissMessage}
          >
            <X size={16} aria-hidden="true" />
          </button>
          {importMessage.kind === 'ok' ? (
            <p>{importMessage.text}</p>
          ) : (
            <>
              <p>
                <AlertTriangle size={16} aria-hidden="true" /> The file was not imported. Nothing in
                the library changed. Fix these and try again:
              </p>
              <ul>
                {importMessage.errors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  )
}
