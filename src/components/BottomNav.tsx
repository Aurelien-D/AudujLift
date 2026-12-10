import { Apple, Dumbbell, Home, TrendingUp, User } from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import { cn } from '../lib/utils'

const ITEMS = [
  { to: '/', label: 'Accueil', icon: Home, end: true },
  { to: '/workouts', label: 'Séances', icon: Dumbbell },
  { to: '/nutrition', label: 'Nutrition', icon: Apple },
  { to: '/progress', label: 'Progrès', icon: TrendingUp },
  { to: '/profile', label: 'Profil', icon: User },
]

/** Onglet actif d'après l'adresse (« /workouts/history » → Séances) ; -1 si aucun. */
function activeIndex(pathname: string): number {
  return ITEMS.findIndex(({ to, end }) => (end ? pathname === to : pathname === to || pathname.startsWith(`${to}/`)))
}

/**
 * Barre d'onglets façon iOS 26 : une capsule de verre qui flotte au-dessus du contenu (le contenu défile dessous).
 * L'onglet actif est marqué par une lentille qui glisse d'un onglet à l'autre (transformation seule, coupée par
 * « Réduire les animations ») ; la couleur et le trait de l'icône le signalent aussi, pas la lentille seule.
 */
export function BottomNav() {
  const { pathname } = useLocation()
  const index = activeIndex(pathname)
  return (
    <nav aria-label="Navigation principale" className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[calc(env(safe-area-inset-bottom)+8px)]">
      <div className="glass glass-materialize pointer-events-auto relative mx-auto flex max-w-md rounded-full p-1">
        {index >= 0 && (
          <span
            aria-hidden
            className="absolute inset-y-1 left-1 rounded-full bg-fg/8 transition-transform duration-[420ms] ease-[cubic-bezier(0.34,1.3,0.64,1)]"
            style={{ width: `calc((100% - 0.5rem) / ${ITEMS.length})`, transform: `translateX(${index * 100}%)` }}
          />
        )}
        {ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                'relative flex min-h-[54px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-medium transition-[color,transform] duration-200 active:scale-95',
                isActive ? 'text-accent' : 'text-fg-soft',
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon size={23} strokeWidth={isActive ? 2.2 : 1.7} />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
