import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { interfaceText } from '../i18n'

export type ChatSettings = {
  model: string
  responseStyle: 'balanced' | 'concise' | 'step-by-step'
  detailLevel: 'brief' | 'standard' | 'in-depth'
  systemInstructions: string
}

type ChatSettingsModalProps = {
  open: boolean
  settings: ChatSettings
  text: typeof interfaceText.en
  onClose: () => void
  onSave: (settings: ChatSettings) => boolean | void
}

type DropdownOption = {
  value: string
  label: string
}

function SettingsDropdown({
  label,
  value,
  options,
  chooseLabel,
  onChange,
}: {
  label: string
  value: string
  options: DropdownOption[]
  chooseLabel: string
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(Math.max(0, options.findIndex((option) => option.value === value)))
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const selectedOption = options.find((option) => option.value === value) ?? options[0]

  useEffect(() => {
    if (!open) return
    optionRefs.current[activeIndex]?.focus()

    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [activeIndex, open])

  function openMenu(index = options.findIndex((option) => option.value === value)) {
    setActiveIndex(Math.max(0, index))
    setOpen(true)
  }

  function handleOptionKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const direction = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((current) => (current + direction + options.length) % options.length)
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      setActiveIndex(event.key === 'Home' ? 0 : options.length - 1)
    } else if (event.key === 'Escape') {
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    }
  }

  return (
    <div className="chat-settings-dropdown" ref={rootRef}>
      <button
        ref={triggerRef}
        className="chat-settings-dropdown-trigger"
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => open ? setOpen(false) : openMenu()}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const selectedIndex = options.findIndex((option) => option.value === value)
            const initialIndex = selectedIndex < 0 ? 0 : selectedIndex
            const nextIndex = event.key === 'ArrowDown'
              ? Math.min(initialIndex + 1, options.length - 1)
              : Math.max(initialIndex - 1, 0)
            openMenu(nextIndex)
          } else if (event.key === 'Escape' && open) {
            event.stopPropagation()
            setOpen(false)
          }
        }}
      >
        <span>{selectedOption?.label ?? chooseLabel}</span>
        <span className={`chat-settings-dropdown-chevron${open ? ' open' : ''}`} aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className="chat-settings-dropdown-menu" role="listbox" aria-label={label}>
          {options.map((option, index) => (
            <button
              ref={(element) => { optionRefs.current[index] = element }}
              className={`chat-settings-dropdown-option${option.value === value ? ' selected' : ''}`}
              type="button"
              role="option"
              aria-selected={option.value === value}
              key={option.value}
              onFocus={() => setActiveIndex(index)}
              onKeyDown={handleOptionKeyDown}
              onClick={() => {
                onChange(option.value)
                setOpen(false)
                triggerRef.current?.focus()
              }}
            >
              <span>{option.label}</span>
              {option.value === value && <span aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function ChatSettingsModal({ open, settings, text, onClose, onSave }: ChatSettingsModalProps) {
  const [draft, setDraft] = useState(settings)
  const [saveError, setSaveError] = useState('')
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
    closeButtonRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return

      const focusableElements = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      )
      if (!focusableElements?.length) return
      const first = focusableElements[0]
      const last = focusableElements[focusableElements.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open])

  if (!open) return null

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const saved = onSave(draft)
      if (saved === false) {
        setSaveError(text.chatSettingsSaveError)
        return
      }
      onClose()
    } catch {
      setSaveError(text.chatSettingsSaveErrorGeneric)
    }
  }

  return (
    <div
      className="chat-settings-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="chat-settings-modal"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-settings-title"
      >
        <header className="chat-settings-header">
          <div>
            <p className="section-kicker">{text.chatSettingsKicker}</p>
            <h2 id="chat-settings-title">{text.chatSettings}</h2>
            <p>{text.chatSettingsIntro}</p>
          </div>
          <button ref={closeButtonRef} className="chat-settings-close" type="button" onClick={onClose} aria-label={text.chatSettingsClose}>
            ×
          </button>
        </header>

        <form onSubmit={handleSubmit}>
          <div className="chat-settings-field">
            <span><strong>{text.chatSettingsAiModel}</strong><small>{text.chatSettingsAiModelHelp}</small></span>
            <SettingsDropdown
              label={text.chatSettingsAiModel}
              value={draft.model}
              options={[
                { value: 'axi-study', label: text.chatSettingsModelStudy },
                { value: 'axi-fast', label: text.chatSettingsModelFast },
                { value: 'axi-reasoning', label: text.chatSettingsModelReasoning },
              ]}
              chooseLabel={text.chatSettingsChoose}
              onChange={(model) => setDraft({ ...draft, model })}
            />
          </div>

          <fieldset className="chat-settings-options">
            <legend>{text.chatSettingsResponseStyle}</legend>
            <p>{text.chatSettingsResponseStyleHelp}</p>
            <div className="chat-settings-choice-grid">
              {([
                ['balanced', text.chatSettingsBalanced, text.chatSettingsBalancedHelp],
                ['concise', text.chatSettingsConcise, text.chatSettingsConciseHelp],
                ['step-by-step', text.chatSettingsStepByStep, text.chatSettingsStepByStepHelp],
              ] as const).map(([value, label, description]) => (
                <label className={`chat-settings-choice${draft.responseStyle === value ? ' selected' : ''}`} key={value}>
                  <input
                    type="radio"
                    name="chat-response-style"
                    value={value}
                    checked={draft.responseStyle === value}
                    onChange={() => setDraft({ ...draft, responseStyle: value })}
                  />
                  <span><strong>{label}</strong><small>{description}</small></span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="chat-settings-field">
            <span><strong>{text.chatSettingsDetail}</strong><small>{text.chatSettingsDetailHelp}</small></span>
            <SettingsDropdown
              label={text.chatSettingsDetail}
              value={draft.detailLevel}
              options={[
                { value: 'brief', label: text.chatSettingsBrief },
                { value: 'standard', label: text.chatSettingsStandard },
                { value: 'in-depth', label: text.chatSettingsInDepth },
              ]}
              chooseLabel={text.chatSettingsChoose}
              onChange={(detailLevel) => {
                if (detailLevel === 'brief' || detailLevel === 'standard' || detailLevel === 'in-depth') {
                  setDraft({ ...draft, detailLevel })
                }
              }}
            />
          </div>

          <label className="chat-settings-instructions">
            <span><strong>{text.chatSettingsInstructions}</strong><small>{text.chatSettingsInstructionsHelp}</small></span>
            <textarea
              value={draft.systemInstructions}
              maxLength={1200}
              rows={4}
              placeholder={text.chatSettingsPlaceholder}
              onChange={(event) => setDraft({ ...draft, systemInstructions: event.target.value })}
            />
            <small className="chat-settings-count">{draft.systemInstructions.length}/1200</small>
          </label>

          {saveError && <p className="chat-settings-error" role="alert">{saveError}</p>}
          <footer className="chat-settings-actions">
            <button className="chat-settings-cancel" type="button" onClick={onClose}>{text.cancel}</button>
            <button className="primary-button" type="submit">{text.chatSettingsSavePreferences}</button>
          </footer>
        </form>
      </section>
    </div>
  )
}
