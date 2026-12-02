import { useEffect, useId, useState } from 'react'

interface Props {
  label: string
  value: number
  min: number
  max: number
  step?: number
  /** Decimal places shown when the value changes from outside (e.g. a drag). */
  decimals?: number
  /** Only send the value on Enter or when leaving the field, not on every key. */
  commitOnBlur?: boolean
  onChange: (value: number) => void
}

/**
 * A number input that lets you type freely. The value is only sent on when
 * it is a valid number within min and max; otherwise the field is marked
 * invalid and the last good value stays in use.
 */
export function NumberField({ label, value, min, max, step = 1, decimals = 2, commitOnBlur = false, onChange }: Props) {
  const id = useId()
  const format = (v: number) => String(Number(v.toFixed(decimals)))
  const [text, setText] = useState(format(value))

  // Follow changes made elsewhere, unless the field already shows that value.
  useEffect(() => {
    setText((current) => (Number(current) === Number(format(value)) ? current : format(value)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const isValid = (t: string) => {
    const v = Number(t)
    return t.trim() !== '' && Number.isFinite(v) && v >= min && v <= max
  }
  const valid = isValid(text)

  function commit() {
    if (isValid(text)) onChange(Number(text))
    else setText(format(value))
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={text}
        aria-invalid={!valid}
        onChange={(e) => {
          setText(e.target.value)
          if (!commitOnBlur && isValid(e.target.value)) onChange(Number(e.target.value))
        }}
        onKeyDown={(e) => {
          if (commitOnBlur && e.key === 'Enter') commit()
        }}
        onBlur={() => (commitOnBlur ? commit() : setText(format(value)))}
      />
      {!valid && (
        <span className="field-error">
          Enter {min} to {max}
        </span>
      )}
    </div>
  )
}
