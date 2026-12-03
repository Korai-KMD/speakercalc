import { ChevronDown, ChevronRight, Users } from 'lucide-react'
import { useState } from 'react'
import type { RowGroup } from '../model/peopleByRow'

interface Props {
  groups: readonly RowGroup[]
  /** The selected person, whose row opens by itself. */
  selectedPersonId: string | null
  onSelectPerson: (id: string) => void
}

function range(g: RowGroup): string {
  if (g.quietestDb === null || g.loudestDb === null) return '–'
  if (g.quietestDb === g.loudestDb) return `${g.loudestDb.toFixed(1)} dB`
  return `${g.quietestDb.toFixed(1)}–${g.loudestDb.toFixed(1)} dB`
}

/**
 * What people hear, summed up row by row instead of a number above every
 * head. Open a row to see each person in it; click a person to select them.
 */
export function PeopleByRowPanel({ groups, selectedPersonId, onSelectPerson }: Props) {
  const selectedRow = groups.find((g) => g.people.some((p) => p.listener.id === selectedPersonId))?.key
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set(selectedRow ? [selectedRow] : []))
  // When someone new is selected, their row opens (you can still close it again).
  const [seenPerson, setSeenPerson] = useState(selectedPersonId)
  if (selectedPersonId !== seenPerson) {
    setSeenPerson(selectedPersonId)
    if (selectedRow && !opened.has(selectedRow)) setOpened(new Set([...opened, selectedRow]))
  }
  const isOpen = (key: string) => opened.has(key)
  const toggle = (key: string) =>
    setOpened((keys) => {
      const next = new Set(keys)
      if (isOpen(key)) next.delete(key)
      else next.add(key)
      return next
    })

  return (
    <section className="panel">
      <h2>
        <Users size={18} aria-hidden="true" /> People by row
      </h2>
      <ul className="row-groups">
        {groups.map((g) => {
          const open = isOpen(g.key)
          const Chevron = open ? ChevronDown : ChevronRight
          return (
            <li key={g.key}>
              <button
                type="button"
                className="row-group-head"
                aria-expanded={open}
                onClick={() => toggle(g.key)}
              >
                <Chevron size={16} aria-hidden="true" />
                <span className="row-group-name">{g.label}</span>
                <span className="row-group-count">
                  {g.people.length} {g.people.length === 1 ? 'person' : 'people'}
                </span>
                <span className="row-group-range">{range(g)}</span>
              </button>
              {open && (
                <ul className="row-group-people">
                  {g.people.map((p) => (
                    <li key={p.listener.id}>
                      <button
                        type="button"
                        className={`link-button${p.listener.id === selectedPersonId ? ' is-selected' : ''}`}
                        onClick={() => onSelectPerson(p.listener.id)}
                      >
                        {p.listener.label}
                      </button>
                      <span>{p.levelDb === null ? '–' : `${p.levelDb.toFixed(1)} dB`}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
      <p className="hint">Click a row to see each person in it, then click a person to select them.</p>
    </section>
  )
}
