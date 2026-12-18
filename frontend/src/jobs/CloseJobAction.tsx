import { useEffect, useRef } from 'react'

type Props = {
  title: string
  confirming: boolean
  busy: boolean
  onOpen: () => void
  onCancel: () => void
  onConfirm: () => void
}

export function CloseJobAction({ title, confirming, busy, onOpen, onCancel, onConfirm }: Props) {
  const trigger = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  useEffect(() => {
    if (confirming) cancel.current?.focus()
    else if (restoreFocus.current) trigger.current?.focus()
    restoreFocus.current = false
  }, [confirming])

  if (!confirming)
    return (
      <button className="secondary" ref={trigger} disabled={busy} onClick={onOpen}>
        Close job<span className="sr-only"> {title}</span>
      </button>
    )
  return (
    <div className="close-confirmation" role="group" aria-label={`Close ${title}`}>
      <p>Remove this job from public search?</p>
      <button
        ref={cancel}
        className="secondary"
        disabled={busy}
        onClick={() => {
          restoreFocus.current = true
          onCancel()
        }}
      >
        Keep published
      </button>
      <button className="confirm-close" disabled={busy} onClick={onConfirm}>
        {busy ? 'Closing…' : 'Confirm closure'}
      </button>
    </div>
  )
}
