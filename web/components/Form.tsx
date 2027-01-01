import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import type { ApiError } from '../api.ts'

type FormError = { message: string; field?: string }

/** Runs a form's request once at a time and keeps the error next to the field it is about. */
export function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FormError>()
  const element = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (!error) return
    const field = element.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? element.current?.querySelector<HTMLElement>('.form-error')
    field?.focus()
  }, [error])

  async function onSubmit(event?: FormEvent) {
    event?.preventDefault()
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      await action()
    } catch (problem) {
      const { message, field } = problem as ApiError
      setError({ message, field })
    } finally {
      setBusy(false)
    }
  }
  const errorFor = (field: string) => (error?.field === field ? error.message : undefined)
  /** Goes on the <form>. An error disappears once the person starts putting it right. */
  const form = { ref: element, onSubmit, onInput: () => error && setError(undefined), noValidate: true }
  return { busy, error, errorFor, form }
}

type FieldProps = {
  label: string
  hint?: ReactNode
  error?: string
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode
}

export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId()
  const note = error || hint ? `${id}-note` : undefined
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': note })}
      {error ? (
        <p className="field-error" id={note}>{error}</p>
      ) : (
        hint && <p className="field-hint" id={note}>{hint}</p>
      )}
    </div>
  )
}

/** Errors that are not about one of the fields on screen. */
export function FormError({ error, fields }: { error?: FormError; fields: string[] }) {
  if (!error || (error.field && fields.includes(error.field))) return null
  return <p className="form-error" role="alert" tabIndex={-1}>{error.message}</p>
}

export function Options({ labels, blank }: { labels: Record<string, string> | readonly string[]; blank?: string }) {
  const entries: [string, string][] = Array.isArray(labels) ? labels.map((label) => [label, label]) : Object.entries(labels)
  return (
    <>
      {blank !== undefined && <option value="">{blank}</option>}
      {entries.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </>
  )
}
