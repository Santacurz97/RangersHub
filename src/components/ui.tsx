import {
  useEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import type { PlayerStatus, ResultKind } from '../types'
import {
  avatarTone,
  getInitials,
  RESULT_LABEL,
  STATUS_LABEL,
} from '../lib/format'

/* ------------------------------ Avatar ------------------------------ */

interface AvatarProps {
  name: string
  seed?: string
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  className?: string
}

export function Avatar({ name, seed, size = 'md', className = '' }: AvatarProps) {
  const tone = avatarTone(seed || name)
  return (
    <span
      className={`avatar avatar--${size} avatar--tone-${tone} ${className}`}
      aria-hidden="true"
    >
      <span className="avatar__text">{getInitials(name)}</span>
    </span>
  )
}

/* --------------------------- Small badges --------------------------- */

export function ResultBadge({
  result,
  subtle = false,
}: {
  result: ResultKind
  subtle?: boolean
}) {
  return (
    <span className={`result-badge result-badge--${result} ${subtle ? 'is-subtle' : ''}`}>
      <i aria-hidden="true" />
      {RESULT_LABEL[result]}
    </span>
  )
}

export function StatusPill({ status }: { status: PlayerStatus }) {
  return (
    <span className={`status-pill status-pill--${status}`}>
      <i aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  )
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <span className="eyebrow">{children}</span>
}

/* ------------------------- Segmented control ------------------------ */

interface SegmentedProps<T extends string> {
  options: { value: T; label: string; count?: number }[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  size?: 'sm' | 'md'
  className?: string
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className = '',
}: SegmentedProps<T>) {
  return (
    <div
      className={`segmented segmented--${size} ${className}`}
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`segmented__item ${value === option.value ? 'is-active' : ''}`}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined ? (
            <span className="segmented__count">{option.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  )
}

/* ----------------------------- Overlays ----------------------------- */

let bodyLockCount = 0
const overlayStack: symbol[] = []

function useBodyLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    bodyLockCount += 1
    document.body.classList.add('is-locked')
    return () => {
      bodyLockCount = Math.max(0, bodyLockCount - 1)
      if (bodyLockCount === 0) document.body.classList.remove('is-locked')
    }
  }, [active])
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function useOverlay(
  active: boolean,
  onClose: () => void,
  panelRef: RefObject<HTMLElement | null>,
) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useBodyLock(active)

  useEffect(() => {
    if (!active) return
    const token = Symbol('overlay')
    overlayStack.push(token)
    const previous = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    const focusTimer = window.setTimeout(() => {
      const target =
        panel?.querySelector<HTMLElement>('[data-autofocus]') ??
        panel?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ??
        panel
      target?.focus({ preventScroll: true })
    }, 30)

    const handleKeyDown = (event: KeyboardEvent) => {
      if (overlayStack[overlayStack.length - 1] !== token) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !panel) return
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((element) => !element.hasAttribute('disabled') && element.offsetParent !== null)
      if (focusables.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('keydown', handleKeyDown, true)
      const index = overlayStack.indexOf(token)
      if (index >= 0) overlayStack.splice(index, 1)
      if (previous && document.contains(previous)) {
        window.setTimeout(() => previous.focus({ preventScroll: true }), 0)
      }
    }
  }, [active, panelRef])
}

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  size = 'md',
  className = '',
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  useOverlay(open, onClose, panelRef)
  if (!open) return null
  return createPortal(
    <div
      className="overlay overlay--modal"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={panelRef}
        className={`modal modal--${size} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className="modal__head">
          <div>
            <h2>{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          <button type="button" className="icon-btn icon-btn--plain" onClick={onClose} aria-label="关闭">
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

interface DrawerProps {
  open: boolean
  onClose: () => void
  ariaLabel: string
  children: ReactNode
  className?: string
}

export function Drawer({ open, onClose, ariaLabel, children, className = '' }: DrawerProps) {
  const panelRef = useRef<HTMLElement>(null)
  useOverlay(open, onClose, panelRef)
  if (!open) return null
  return createPortal(
    <div
      className="overlay overlay--drawer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        ref={panelRef}
        className={`drawer ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
      >
        <button
          type="button"
          className="drawer__close"
          aria-label="关闭详情"
          onClick={onClose}
        >
          <X size={20} />
        </button>
        {children}
      </aside>
    </div>,
    document.body,
  )
}

/* ---------------------------- Empty state --------------------------- */

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
  compact?: boolean
}) {
  return (
    <div className={`empty-state ${compact ? 'empty-state--compact' : ''}`}>
      <span className="empty-state__icon">{icon}</span>
      <strong>{title}</strong>
      <p>{description}</p>
      {action}
    </div>
  )
}
