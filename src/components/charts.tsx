// Graphiques affichés juste après le reste de l'écran : leur place est réservée, rien ne bouge quand ils arrivent.
import { lazy, startTransition, Suspense, useEffect, useState, type ComponentProps, type ReactNode } from 'react'

const Trend = lazy(() => import('./charts-impl').then((m) => ({ default: m.TrendChart })))
const Bars = lazy(() => import('./charts-impl').then((m) => ({ default: m.BarsChart })))

function AfterPage({ height, children }: { height: number; children: ReactNode }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    // Le temps de l'animation d'ouverture de l'écran
    const t = setTimeout(() => startTransition(() => setReady(true)), 200)
    return () => clearTimeout(t)
  }, [])
  const empty = <div style={{ height }} />
  return ready ? <Suspense fallback={empty}>{children}</Suspense> : empty
}

export function TrendChart({ height = 180, ...props }: ComponentProps<typeof Trend>) {
  if (props.data.length < 2) return <p className="py-8 text-center text-sm text-muted">Pas encore assez de données pour tracer une courbe.</p>
  return (
    <AfterPage height={height}>
      <Trend height={height} {...props} />
    </AfterPage>
  )
}

export function BarsChart({ height = 160, ...props }: ComponentProps<typeof Bars>) {
  return (
    <AfterPage height={height}>
      <Bars height={height} {...props} />
    </AfterPage>
  )
}
