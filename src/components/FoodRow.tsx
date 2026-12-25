import { AlertTriangle, ChefHat, Star, Utensils } from 'lucide-react'
import { useState } from 'react'
import { nutritionIssues } from '../lib/nutrition-quality'
import type { Food } from '../lib/types'

export function NutriScore({ grade }: { grade?: string }) {
  if (!grade) return null
  const colors: Record<string, string> = { a: '#038141', b: '#85bb2f', c: '#fecb02', d: '#ee8100', e: '#e63e11' }
  return (
    <span className="inline-flex size-5 items-center justify-center rounded text-[11px] font-black text-white uppercase" style={{ background: colors[grade] }} title="Nutri-Score">
      {grade}
    </span>
  )
}

export function FoodRow({ food, onClick }: { food: Food; onClick: () => void }) {
  // Photo injoignable (hors connexion) : icône neutre plutôt qu'une image cassée
  const [broken, setBroken] = useState(false)
  const img = broken ? undefined : food.imageUrl || food.thumb
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left active:bg-raised">
      <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-raised">
        {img ? (
          <img src={img} alt="" loading="lazy" onError={() => setBroken(true)} className="size-full object-cover" />
        ) : food.recipe ? (
          <ChefHat size={18} strokeWidth={1.75} className="text-accent" />
        ) : (
          <Utensils size={18} strokeWidth={1.75} className="text-muted" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-medium">{food.name}</span>
          {food.favorite && <Star size={12} className="shrink-0 fill-accent text-accent" />}
          {food.source !== 'ciqual' && !food.recipe && nutritionIssues(food.per100, food.name).length > 0 && (
            <AlertTriangle size={12} className="shrink-0 text-warn" aria-label="Valeurs à vérifier" />
          )}
        </div>
        <div className="truncate text-xs text-muted">
          {food.brand ? `${food.brand} · ` : ''}
          {Math.round(food.per100.kcal)} kcal · P {Math.round(food.per100.protein)} · G {Math.round(food.per100.carbs)} · L {Math.round(food.per100.fat)}{' '}
          <span className="text-muted">/100{food.unit}</span>
        </div>
      </div>
      <NutriScore grade={food.nutriscore} />
    </button>
  )
}
