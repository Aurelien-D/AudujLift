import { ChevronLeft, X } from 'lucide-react'
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { cn, formatNumber, parseNum } from '../lib/utils'
import { SolarSigil } from './SolarSigil'

// ---------- Page ----------

export function Page({
  title,
  back,
  actions,
  children,
  className,
  subtitle,
  wide,
}: {
  title?: ReactNode
  subtitle?: ReactNode
  back?: boolean | string
  actions?: ReactNode
  children: ReactNode
  className?: string
  /** Sur écran large (pliant déplié, tablette), le contenu prend toute la largeur : la page gère ses colonnes */
  wide?: boolean
}) {
  const navigate = useNavigate()
  // Écrans principaux (sans retour) : grand titre façon iOS, qui passe dans la barre quand il défile dessous
  const large = !back && typeof title === 'string'
  const [collapsed, setCollapsed] = useState(false)
  const header = useRef<HTMLElement>(null)
  const bigTitle = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const el = bigTitle.current
    if (!large || !el) return
    const io = new IntersectionObserver(([e]) => setCollapsed(!e.isIntersecting), { rootMargin: `-${header.current?.offsetHeight ?? 44}px 0px 0px 0px` })
    io.observe(el)
    return () => io.disconnect()
  }, [large])
  const solid = !large || collapsed
  return (
    <div className="min-h-dvh">
      {(title || back || actions) && (
        <header
          ref={header}
          // Pas de bandeau opaque : le contenu passe sous la barre et se floute au bord (bord de défilement) ;
          // seuls le bouton retour et les actions sont en verre, regroupés dans une capsule.
          data-edge={solid ? 'on' : 'off'}
          className="scroll-edge pt-safe sticky top-0 z-30"
        >
          <div className={cn('mx-auto flex h-14 max-w-xl items-center gap-2 px-3', wide && 'fold:max-w-5xl')}>
            {back && (
              <button
                aria-label="Retour"
                onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))}
                className="glass glass-interactive flex size-11 shrink-0 items-center justify-center rounded-full text-fg"
              >
                <ChevronLeft size={26} strokeWidth={2.2} className="-ml-0.5" />
              </button>
            )}
            {large ? (
              <div aria-hidden className={cn('min-w-0 flex-1 truncate px-1 text-[17px] font-semibold transition-opacity duration-200', collapsed ? 'opacity-100' : 'opacity-0')}>
                {title}
              </div>
            ) : (
              <div className="min-w-0 flex-1 px-1">
                <h1 className="truncate text-[17px] leading-tight font-semibold">{title}</h1>
                {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
              </div>
            )}
            {actions && <div className="bar-actions glass flex shrink-0 items-center gap-0.5 rounded-full p-0.5">{actions}</div>}
          </div>
        </header>
      )}
      <main className={cn('animate-page mx-auto max-w-xl px-4 pb-36', wide && 'fold:max-w-5xl', large ? 'pt-0' : 'pt-3', className)}>
        {large && (
          <h1 ref={bigTitle} className="mb-3 text-[34px] leading-[1.2] font-bold tracking-tight">
            {title}
          </h1>
        )}
        {children}
      </main>
    </div>
  )
}

// ---------- Boutons ----------

type Variant = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'danger' | 'outline'
const VARIANTS: Record<Variant, string> = {
  // Principal : bouton plein, couleur d'accent
  primary: 'bg-accent text-on-accent font-semibold active:bg-accent-soft',
  // Secondaire : bouton gris
  secondary: 'bg-raised text-fg active:bg-line',
  // Tertiaire : texte seul, couleur d'accent
  tertiary: 'text-accent active:bg-accent/10',
  ghost: 'text-muted active:bg-raised',
  danger: 'bg-danger/12 text-danger active:bg-danger/20',
  outline: 'border border-line text-fg active:bg-raised',
}

export function Button({ variant = 'secondary', size = 'md', className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <button
      {...props}
      className={cn(
        'press inline-flex items-center justify-center gap-2 rounded-[14px] select-none disabled:opacity-40',
        size === 'sm' && 'h-9 rounded-[10px] px-3 text-sm font-medium',
        size === 'md' && 'h-12 px-4 text-[15px] font-medium',
        size === 'lg' && 'h-[52px] px-5 text-[17px] font-semibold',
        VARIANTS[variant],
        className,
      )}
    />
  )
}

export function IconButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  // 44 px minimum : taille de doigt recommandée sur téléphone
  return (
    <button
      {...props}
      className={cn('press inline-flex min-h-11 min-w-11 items-center justify-center rounded-full p-2 text-accent active:opacity-50 disabled:opacity-40', className)}
    />
  )
}

// ---------- Conteneurs ----------

/** Liste groupée façon iOS : lignes dans un seul bloc, séparées par un filet aligné sur le texte (`inset`). */
export function List({ children, inset = '1rem', className }: { children: ReactNode; inset?: string; className?: string }) {
  return (
    <div className={cn('list-rows', className)} style={{ '--sep-inset': inset } as React.CSSProperties}>
      {children}
    </div>
  )
}

/** Carte : bloc blanc (ou gris foncé) arrondi, sans bordure. `glow` est conservé pour compatibilité, sans effet. */
export function Card({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void; glow?: boolean }) {
  return (
    <div onClick={onClick} className={cn('rounded-2xl bg-surface p-4', onClick && 'press cursor-pointer active:bg-raised/60', className)}>
      {children}
    </div>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mt-7 mb-2 flex items-baseline justify-between gap-2 px-1">
      <h2 className="text-[20px] leading-tight font-bold">{children}</h2>
      {action}
    </div>
  )
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-6 py-12 text-center">
      <div className="mb-2 text-faint">{icon ?? <SolarSigil size={44} />}</div>
      <p className="text-[20px] font-semibold text-fg">{title}</p>
      {children && <div className="text-[15px] text-muted">{children}</div>}
    </div>
  )
}

// ---------- Bottom sheet ----------

export function Sheet({ open, onClose, title, children, full }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; full?: boolean }) {
  const [dy, setDy] = useState(0)
  const drag = useRef<{ y: number; t: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])
  if (!open) return null
  const release = () => {
    const d = drag.current
    drag.current = null
    setDragging(false)
    if (!d) return
    // Tirée assez bas, ou lancée vers le bas d'un geste vif : on ferme ; sinon elle revient en place
    if (dy > 110 || (dy > 40 && dy / Math.max(1, Date.now() - d.t) > 0.5)) onClose()
    setDy(0)
  }
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div className="animate-fade absolute inset-0 bg-black/40" style={dy ? { opacity: Math.max(0.3, 1 - dy / 500) } : undefined} onClick={onClose} />
      <div
        role="dialog"
        aria-modal
        aria-label={typeof title === 'string' ? title : undefined}
        style={dy ? { transform: `translateY(${dy}px)` } : undefined}
        className={cn(
          'elevated animate-sheet relative flex w-full max-w-xl flex-col text-fg',
          !dragging && 'transition-transform duration-200',
          // Feuille partielle : panneau de verre épais qui flotte, décollé des bords (comme iOS 26).
          // Plein écran : surface pleine, le verre n'aurait derrière lui que le voile sombre à réfracter.
          full
            ? 'pb-safe h-[94dvh] rounded-t-[20px] bg-canvas shadow-[0_-8px_40px_rgba(0,0,0,0.18)]'
            : 'glass glass-thick mx-2 mb-[calc(env(safe-area-inset-bottom)+8px)] max-h-[88dvh] overflow-hidden rounded-[30px]',
        )}
      >
        {/* Comme une feuille iOS : on la ferme en la tirant vers le bas par son en-tête */}
        <div
          className="touch-none"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return
            drag.current = { y: e.clientY, t: Date.now() }
            setDragging(true)
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => drag.current && setDy(Math.max(0, e.clientY - drag.current.y))}
          onPointerUp={release}
          onPointerCancel={release}
        >
          <div className="mx-auto mt-1.5 h-[5px] w-9 rounded-full bg-faint/60" aria-hidden />
          <div className="flex items-center gap-2 px-4 pt-3 pb-3">
            <div className="min-w-0 flex-1 text-[20px] leading-tight font-bold">{title}</div>
            <button aria-label="Fermer" onClick={onClose} className="press -m-2 flex size-11 items-center justify-center">
              <span className="flex size-[30px] items-center justify-center rounded-full bg-raised text-muted">
                <X size={17} strokeWidth={2.75} />
              </span>
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

/** Liste d'actions dans une feuille (menus contextuels). */
export function ActionList({ items }: { items: { icon?: ReactNode; label: string; onClick: () => void; danger?: boolean; hidden?: boolean }[] }) {
  return (
    <List inset="3.25rem">
      {items
        .filter((i) => !i.hidden)
        .map((i) => (
          <button
            key={i.label}
            onClick={i.onClick}
            className={cn('flex w-full items-center gap-3 px-4 py-3.5 text-left text-[17px] active:bg-raised', i.danger ? 'text-danger' : 'text-fg')}
          >
            <span className={cn('flex w-6 justify-center', i.danger ? 'text-danger' : 'text-accent')}>{i.icon}</span>
            {i.label}
          </button>
        ))}
    </List>
  )
}

// ---------- Champs ----------

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

export const inputClass = 'w-full rounded-xl bg-raised px-3 py-3 text-base text-fg placeholder:text-muted/70 outline-none transition-shadow focus:ring-2 focus:ring-accent/50'

/** Champ numérique tolérant la virgule, qui conserve la saisie intermédiaire ("72,"). */
export function NumberInput({
  value,
  onChange,
  className,
  placeholder,
  decimals = true,
  ...rest
}: {
  value: number | undefined
  onChange: (v: number | undefined) => void
  className?: string
  placeholder?: string
  decimals?: boolean
  'aria-label'?: string
  autoFocus?: boolean
}) {
  const [text, setText] = useState(value == null ? '' : String(value).replace('.', ','))
  useEffect(() => {
    // Synchronise si la valeur change de l'extérieur
    if (parseNum(text) !== value) setText(value == null ? '' : String(value).replace('.', ','))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input
      {...rest}
      type="text"
      inputMode={decimals ? 'decimal' : 'numeric'}
      enterKeyHint="next"
      value={text}
      placeholder={placeholder}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,]/g, '')
        setText(t)
        onChange(parseNum(t))
      }}
      className={cn(inputClass, className)}
    />
  )
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  className?: string
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as T)} className={cn(inputClass, 'appearance-none', className)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Chip({ active, children, onClick }: { active?: boolean; children: ReactNode; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'press shrink-0 rounded-full px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors',
        active ? 'bg-accent text-on-accent' : 'bg-raised text-fg active:bg-line',
      )}
    >
      {children}
    </button>
  )
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode }[] }) {
  return (
    <div className="flex rounded-[10px] bg-raised p-0.5">
      {tabs.map((t) => (
        <button
          key={t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            'flex-1 rounded-lg py-1.5 text-[13px] transition-colors',
            value === t.value ? 'bg-segment font-semibold text-fg shadow-[0_1px_4px_rgba(0,0,0,0.14)]' : 'font-medium text-fg',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

// ---------- Visualisations ----------

export function Ring({
  value,
  max,
  size = 120,
  stroke = 10,
  color = 'var(--color-accent)',
  children,
}: {
  value: number
  max: number
  size?: number
  stroke?: number
  color?: string
  children?: ReactNode
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = max > 0 ? Math.min(1, value / max) : 0
  const over = max > 0 && value > max * 1.05
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--color-raised)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={over ? 'var(--color-danger)' : color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: 'stroke-dashoffset .6s cubic-bezier(0.2,0.8,0.2,1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  )
}

export function MacroBar({ label, value, goal, color, unit = 'g' }: { label: string; value: number; goal: number; color: string; unit?: string }) {
  const pct = goal > 0 ? Math.min(100, (value / goal) * 100) : 0
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-1.5 flex items-baseline justify-between gap-1 text-xs">
        <span className="font-medium text-fg-soft">{label}</span>
        <span className="truncate text-muted">
          <span className="font-semibold text-fg">{Math.round(value)}</span>/{goal}
          {unit}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-raised">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  )
}

export function Stat({ label, value, unit, accent }: { label: string; value: ReactNode; unit?: string; accent?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={cn('mt-0.5 truncate font-display text-[22px] font-semibold', accent && 'text-accent')}>
        {value}
        {unit && <span className="ml-1 text-[13px] font-medium tracking-normal text-muted">{unit}</span>}
      </div>
    </div>
  )
}

export function MacroLine({ kcal, protein, carbs, fat }: { kcal: number; protein: number; carbs: number; fat: number }) {
  return (
    <span className="text-xs text-muted">
      {Math.round(kcal)} kcal · <span className="text-protein">P {formatNumber(protein, 0)}</span> · <span className="text-carbs">G {formatNumber(carbs, 0)}</span> ·{' '}
      <span className="text-fat">L {formatNumber(fat, 0)}</span>
    </span>
  )
}

/** Petit toast éphémère (records, confirmations) */
export function Toast({ children, tone = 'gold' }: { children: ReactNode; tone?: 'gold' | 'record' }) {
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+12px)] z-[60] flex justify-center px-4">
      <div
        className={cn(
          // Capsule de verre qui se matérialise ; un record garde son halo violet (forme + couleur + texte, pas la couleur seule)
          'elevated glass pointer-events-auto flex items-center gap-2.5 rounded-full px-5 py-3 text-sm font-medium text-fg',
          tone === 'record' ? 'animate-record' : 'glass-materialize-pop',
        )}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}

/** Interrupteur on/off avec libellé et explication. */
export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 py-1.5">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] text-fg">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden
        className={cn(
          'relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-accent/60',
          checked ? 'bg-[#34c759]' : 'bg-line',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 size-[27px] rounded-full bg-white shadow-[0_2px_5px_rgba(0,0,0,0.25)] transition-transform duration-200',
            checked ? 'translate-x-[22px]' : 'translate-x-0.5',
          )}
        />
      </span>
    </label>
  )
}
