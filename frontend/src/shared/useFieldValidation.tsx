import { useLayoutEffect, useRef, useState, type ChangeEvent } from 'react'

type Field = HTMLInputElement | HTMLTextAreaElement

export function useFieldValidation(messageFor: (field: Field) => string) {
  const [errors, setErrors] = useState<Record<string, string> | null>(null)
  const focusTarget = useRef<Field | null>(null)

  // Focus after React has attached the error description to the field.
  useLayoutEffect(() => {
    focusTarget.current?.focus()
    focusTarget.current = null
  }, [errors])

  function check(field: Field) {
    field.setCustomValidity('')
    field.setCustomValidity(messageFor(field))
    return field.validationMessage
  }

  function validate(form: HTMLFormElement) {
    const messages: Record<string, string> = {}
    for (const field of form.elements) {
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) continue
      const message = check(field)
      if (message) {
        messages[field.id] = message
        focusTarget.current ??= field
      }
    }
    setErrors(messages)
    return Object.keys(messages).length === 0
  }

  function fieldProps(id: string, hint?: string) {
    const invalid = Boolean(errors?.[id])
    return {
      id,
      'aria-invalid': invalid || undefined,
      'aria-describedby': [hint, invalid && `${id}-error`].filter(Boolean).join(' ') || undefined,
      onChange(event: ChangeEvent<Field>) {
        if (errors === null) return
        const message = check(event.currentTarget)
        setErrors(previous => ({ ...previous, [id]: message }))
      },
    }
  }

  function errorFor(id: string) {
    const message = errors?.[id]
    return message ? <p className="field-error" id={`${id}-error`}>{message}</p> : null
  }

  return { validate, fieldProps, errorFor }
}
