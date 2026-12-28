import { Calculator, Download, Info, Smartphone, Upload, Users } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ProfileAvatar, ProfileSwitcher } from '../components/ProfileSwitcher'
import { Button, Card, Chip, Field, inputClass, NumberInput, Page, SectionTitle, Select, Tabs, Toggle } from '../components/ui'
import { RestSelect } from '../components/workout-parts'
import { AUTO_BACKUP_FOLDER, AUTO_BACKUP_KEEP, runAutoBackup, setAutoBackup, useAutoBackup } from '../lib/auto-backup'
import { DriveSendSettings, DriveViewSettings } from '../components/DriveSettings'
import { HealthSettings } from '../components/HealthSettings'
import { tidyPhotos } from '../lib/photos'
import { describeRestore, readBackup, restoreBackup, saveBackupFile } from '../lib/backup'
import { downloadAndInstall, installStepLabel } from '../lib/app-install'
import { APP_VERSION, checkForUpdate, IS_NATIVE } from '../lib/app-update'
import { db, saveSettings } from '../lib/db'
import { saveWeight } from '../lib/health'
import { alertDialog, confirmDialog, toast } from '../lib/dialog'
import { nativeRest, type NativeRestStatus } from '../lib/native-rest'
import { useLatestBodyweight, useSettings } from '../lib/hooks'
import { ACTIVITY_LABELS, GOAL_LABELS, suggestGoals } from '../lib/nutrition'
import { forgetOffAccount, offAccount } from '../lib/off-contribute'
import { aiKey, aiUsage, forgetAiKey, maskKey } from '../lib/plate-ai'
import { AiKeySetup } from './nutrition/PlatePhoto'
import { StravaSettings } from '../components/StravaSettings'
import { stravaConfig } from '../lib/strava'
import { activeProfile, listProfiles, renameProfile } from '../lib/profiles'
import { setThemePref, themePref, type ThemePref } from '../lib/theme'
import type { Activity, Goal, Settings } from '../lib/types'
import { cn, formatShortDate, toISODate } from '../lib/utils'

/** Disques proposés dans « Disques disponibles » (kg, un disque = un côté de la barre). */
const PLATE_CHOICES = [25, 20, 15, 10, 5, 2.5, 1.25, 1, 0.5]

const SECTIONS = [
  { id: 'moi', label: 'Moi' },
  { id: 'nutrition', label: 'Nutrition' },
  { id: 'entrainement', label: 'Entraînement' },
  { id: 'apparence', label: 'Apparence' },
  { id: 'services', label: 'Services' },
  { id: 'donnees', label: 'Données' },
  { id: 'a-propos', label: 'À propos' },
]

export default function Profile() {
  const stored = useSettings()
  const bw = useLatestBodyweight()
  const [s, setS] = useState<Settings>(stored)
  const [weight, setWeight] = useState<number | undefined>(bw)
  const [saved, setSaved] = useState(false)
  const [suggestion, setSuggestion] = useState<ReturnType<typeof suggestGoals> | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [switcher, setSwitcher] = useState(false)
  /** Change après une restauration : la liste des profils est relue */
  const [restored, setRestored] = useState(0)
  const [updateState, setUpdateState] = useState('')
  const [theme, setTheme] = useState<ThemePref>(themePref)
  const [offUser, setOffUser] = useState(() => offAccount()?.userId)
  // Strava reste déplié s'il est déjà connecté, en cours de réglage, ou au retour de l'autorisation
  const [stravaOpen] = useState(() => !!stravaConfig()?.clientSecret || /strava_(code|error)=/.test(location.hash))
  const [aiKeyValue, setAiKeyValue] = useState(() => aiKey())
  const usage = aiUsage()
  const profile = activeProfile()

  // Enregistrement automatique : chaque modification est écrite peu après la saisie (et en quittant la page).
  // Seuls les réglages touchés sont écrits, pour ne pas écraser ceux gérés ailleurs (sauvegarde, semaines allégées…).
  const draft = useRef<Settings>(stored)
  const pending = useRef<Partial<Settings>>({})
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pendingWeight = useRef<number | undefined>(undefined)
  const weightTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    timer.current = undefined
    const p = pending.current
    if (!Object.keys(p).length) return
    pending.current = {}
    await saveSettings({ ...p, onboarded: true })
    if (typeof p.name === 'string' && p.name.trim()) renameProfile(activeProfile().id, p.name)
    setSaved(true)
  }, [])

  /** Un poids modifié devient la pesée du jour (comme dans Progrès → Corps). */
  const flushWeight = useCallback(async () => {
    clearTimeout(weightTimer.current)
    weightTimer.current = undefined
    const w = pendingWeight.current
    pendingWeight.current = undefined
    if (!w || w < 20 || w > 400) return
    if ((await db.bodyweights.orderBy('date').last())?.weight === w) return
    await saveWeight(toISODate(), w)
    setSaved(true)
  }, [])

  useEffect(() => {
    // Rien à reprendre de la base tant qu'une saisie attend d'être enregistrée
    if (timer.current || Object.keys(pending.current).length) return
    // Un nouveau profil reprend le prénom saisi à sa création
    const next = { ...stored, name: stored.name || (profile.name !== 'Moi' ? profile.name : '') }
    draft.current = next
    setS(next)
  }, [stored, profile.name])
  useEffect(() => {
    setWeight((w) => w ?? bw)
  }, [bw])
  useEffect(() => {
    // En quittant la page ou l'appli, ce qui attend est écrit tout de suite
    const now = () => {
      void flush()
      void flushWeight()
    }
    const onHide = () => document.visibilityState === 'hidden' && now()
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      now()
    }
  }, [flush, flushWeight])

  const patch = (p: Partial<Settings>) => {
    draft.current = { ...draft.current, ...p }
    pending.current = { ...pending.current, ...p }
    setS(draft.current)
    setSaved(false)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 500)
  }
  const patchGoals = (p: Partial<Settings['goals']>) => patch({ goals: { ...draft.current.goals, ...p } })
  const patchRest = (p: Partial<Settings['restGoals']>) => patch({ restGoals: { ...draft.current.restGoals, ...p } })
  const changeWeight = (w: number | undefined) => {
    setWeight(w)
    pendingWeight.current = w
    setSaved(false)
    clearTimeout(weightTimer.current)
    weightTimer.current = setTimeout(() => void flushWeight(), 1200)
  }
  const togglePlate = (plate: number) => {
    const has = s.availablePlates.includes(plate)
    patch({ availablePlates: (has ? s.availablePlates.filter((x) => x !== plate) : [...s.availablePlates, plate]).sort((a, b) => b - a) })
  }

  const compute = () => {
    if (!weight) return toast('Renseigne ton poids pour calculer tes besoins')
    setSuggestion(suggestGoals({ sex: s.sex, weightKg: weight, heightCm: s.heightCm, age: new Date().getFullYear() - s.birthYear, activity: s.activity, goal: s.goal }))
  }

  const macroKcal = s.goals.protein * 4 + s.goals.carbs * 4 + s.goals.fat * 9
  const pct = (k: number) => (macroKcal ? `${Math.round((k / macroKcal) * 100)} %` : undefined)

  return (
    <Page title="Profil & réglages" actions={saved ? <span className="animate-fade px-3 py-2 text-sm font-medium text-accent">Enregistré ✓</span> : undefined}>
      <Card className="flex items-center gap-3" onClick={() => setSwitcher(true)}>
        <ProfileAvatar profile={profile} />
        <div className="min-w-0 flex-1">
          <div className="text-xs text-muted">Profil actif</div>
          <div className="truncate font-bold">{s.name || profile.name}</div>
        </div>
        <span className="flex items-center gap-1.5 text-sm font-medium text-accent">
          <Users size={18} /> {listProfiles().length > 1 ? 'Changer' : 'Ajouter un profil'}
        </span>
      </Card>
      <ProfileSwitcher key={restored} open={switcher} onClose={() => setSwitcher(false)} />

      {/* Page longue : accès direct à chaque partie */}
      <nav aria-label="Parties des réglages" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {SECTIONS.map(({ id, label }) => (
          <Chip key={id} onClick={() => document.getElementById(`reglages-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            {label}
          </Chip>
        ))}
      </nav>
      <p className="mt-2 px-1 text-xs text-muted">Tes réglages s'enregistrent tout seuls, dès que tu les modifies.</p>

      <Section id="moi" title="Moi">
        <Card className="space-y-3">
          <Field label="Prénom">
            <input value={s.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Ton prénom" className={inputClass} />
          </Field>
          <Field label="Sexe">
            <Tabs
              value={s.sex}
              onChange={(sex) => patch({ sex })}
              tabs={[
                { value: 'male', label: 'Homme' },
                { value: 'female', label: 'Femme' },
              ]}
            />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Naissance">
              <NumberInput value={s.birthYear} onChange={(v) => v && patch({ birthYear: v })} decimals={false} placeholder="Année" />
            </Field>
            <Field label="Taille (cm)">
              <NumberInput value={s.heightCm} onChange={(v) => v && patch({ heightCm: v })} decimals={false} />
            </Field>
            <Field label="Poids (kg)">
              <NumberInput value={weight} onChange={changeWeight} />
            </Field>
          </div>
          <p className="-mt-1 text-xs text-muted">
            Sexe, âge, taille et poids servent aussi à calculer tes rangs (Progrès → Rangs). Un poids modifié ici devient ta pesée du jour (Progrès → Corps).
          </p>
          <Field label="Niveau d'activité" hint={ACTIVITY_LABELS[s.activity].hint}>
            <Select
              value={s.activity}
              onChange={(activity) => patch({ activity })}
              options={Object.entries(ACTIVITY_LABELS).map(([value, a]) => ({ value: value as Activity, label: a.label }))}
            />
          </Field>
          <Field label="Objectif">
            <Select value={s.goal} onChange={(goal) => patch({ goal })} options={Object.entries(GOAL_LABELS).map(([value, g]) => ({ value: value as Goal, label: g.label }))} />
          </Field>
          <Field label="Physique visé (facultatif)" hint="Décris-le librement : l'IA en tient compte dans l'analyse de ton physique.">
            <input
              value={s.physiqueGoal ?? ''}
              onChange={(e) => patch({ physiqueGoal: e.target.value })}
              maxLength={160}
              placeholder="ex. Henry Cavill dans Man of Steel"
              className={inputClass}
            />
          </Field>
          <Button variant="outline" className="w-full" onClick={compute}>
            <Calculator size={18} className="text-accent" /> Calculer mes besoins
          </Button>
          {suggestion && (
            <div className="animate-pop rounded-xl bg-accent/10 p-3 text-sm">
              <p className="text-fg-soft">
                Métabolisme de base : <b>{suggestion.bmr} kcal</b> · Dépense journalière : <b>{suggestion.tdee} kcal</b>
              </p>
              <p className="mt-1 font-semibold text-accent-soft">
                Proposition : {suggestion.kcal} kcal · P {suggestion.protein} g · G {suggestion.carbs} g · L {suggestion.fat} g
              </p>
              <Button
                variant="primary"
                size="sm"
                className="mt-2 w-full"
                onClick={() => {
                  patchGoals({ kcal: suggestion.kcal, protein: suggestion.protein, carbs: suggestion.carbs, fat: suggestion.fat })
                  setSuggestion(null)
                  toast('Objectifs nutrition mis à jour')
                }}
              >
                Appliquer ces objectifs
              </Button>
            </div>
          )}
        </Card>
      </Section>

      <Section id="nutrition" title="Objectifs nutrition (par jour)">
        <Card className="space-y-3">
          <Toggle
            checked={s.splitGoals}
            onChange={(splitGoals) => patch({ splitGoals })}
            label="Objectifs différents les jours de repos"
            hint="Les objectifs ci-dessous valent alors pour les jours d'entraînement."
          />
          <div className="grid grid-cols-2 gap-2">
            <Field label="Calories (kcal)" hint={macroKcal && Math.abs(macroKcal - s.goals.kcal) > 50 ? `Les macros font ${Math.round(macroKcal)} kcal` : undefined}>
              <NumberInput value={s.goals.kcal} onChange={(v) => patchGoals({ kcal: v ?? 0 })} decimals={false} />
            </Field>
            <Field label="Eau (ml)">
              <NumberInput value={s.goals.waterMl} onChange={(v) => patchGoals({ waterMl: v ?? 0 })} decimals={false} />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Protéines (g)" hint={pct(s.goals.protein * 4)}>
              <NumberInput value={s.goals.protein} onChange={(v) => patchGoals({ protein: v ?? 0 })} decimals={false} />
            </Field>
            <Field label="Glucides (g)" hint={pct(s.goals.carbs * 4)}>
              <NumberInput value={s.goals.carbs} onChange={(v) => patchGoals({ carbs: v ?? 0 })} decimals={false} />
            </Field>
            <Field label="Lipides (g)" hint={pct(s.goals.fat * 9)}>
              <NumberInput value={s.goals.fat} onChange={(v) => patchGoals({ fat: v ?? 0 })} decimals={false} />
            </Field>
          </div>
          {s.splitGoals && (
            <div className="animate-fade space-y-2 border-t border-line/60 pt-3">
              <div className="label">Jours de repos</div>
              <div className="grid grid-cols-4 gap-2">
                <Field label="Kcal">
                  <NumberInput value={s.restGoals.kcal} onChange={(v) => patchRest({ kcal: v ?? 0 })} decimals={false} />
                </Field>
                <Field label="Prot.">
                  <NumberInput value={s.restGoals.protein} onChange={(v) => patchRest({ protein: v ?? 0 })} decimals={false} />
                </Field>
                <Field label="Gluc.">
                  <NumberInput value={s.restGoals.carbs} onChange={(v) => patchRest({ carbs: v ?? 0 })} decimals={false} />
                </Field>
                <Field label="Lip.">
                  <NumberInput value={s.restGoals.fat} onChange={(v) => patchRest({ fat: v ?? 0 })} decimals={false} />
                </Field>
              </div>
              <Button
                variant="tertiary"
                size="sm"
                onClick={() => {
                  const kcal = Math.round((s.goals.kcal * 0.85) / 10) * 10
                  patchRest({ kcal, protein: s.goals.protein, fat: s.goals.fat, carbs: Math.max(0, Math.round((kcal - s.goals.protein * 4 - s.goals.fat * 9) / 4)) })
                }}
              >
                Proposer : −15 % sur les glucides
              </Button>
            </div>
          )}
        </Card>
      </Section>

      <Section id="entrainement" title="Entraînement">
        <Card className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Repos par défaut">
              <RestSelect field value={s.defaultRestSec} onChange={(defaultRestSec) => patch({ defaultRestSec })} />
            </Field>
            <Field label="Séances / semaine">
              <NumberInput value={s.weeklyWorkoutGoal} onChange={(v) => v && patch({ weeklyWorkoutGoal: Math.min(7, v) })} decimals={false} />
            </Field>
          </div>
          <Field label="Poids de la barre (kg)">
            <NumberInput value={s.barWeight} onChange={(v) => patch({ barWeight: v ?? 20 })} />
          </Field>
          <div>
            <span className="mb-1.5 block text-[13px] text-muted">Disques disponibles (kg)</span>
            <div className="flex flex-wrap gap-1.5">
              {PLATE_CHOICES.map((plate) => (
                <Chip key={plate} active={s.availablePlates.includes(plate)} onClick={() => togglePlate(plate)}>
                  {String(plate).replace('.', ',')}
                </Chip>
              ))}
            </div>
            <span className="mt-1 block text-xs text-muted">Le calculateur de disques ne propose que ceux de ta salle.</span>
          </div>
          <div className="divide-y divide-line/50 border-t border-line/60 pt-1">
            <Toggle
              checked={s.autoProgression}
              onChange={(autoProgression) => patch({ autoProgression })}
              label="Progression automatique"
              hint="Charge augmentée quand toutes les reps visées ont été réussies. Le palier dépend de l'exercice et se règle sur sa fiche (crayon)."
            />
            <Toggle checked={s.askRpe} onChange={(askRpe) => patch({ askRpe })} label="Noter l'effort (RPE)" hint="Propose une note de 6 à 10 après chaque série (facultatif)." />
            <Toggle
              checked={s.keepAwake}
              onChange={(keepAwake) => patch({ keepAwake })}
              label="Écran toujours allumé en séance"
              hint="Évite de déverrouiller le téléphone entre les séries."
            />
            <LockScreenRest />
          </div>
        </Card>
      </Section>

      <Section id="apparence" title="Apparence">
        <Card>
          <Tabs
            value={theme}
            onChange={(t) => {
              setTheme(t)
              setThemePref(t)
            }}
            tabs={[
              { value: 'auto', label: 'Automatique' },
              { value: 'light', label: 'Clair' },
              { value: 'dark', label: 'Sombre' },
            ]}
          />
          <p className="mt-2 text-xs text-muted">Automatique suit le réglage clair ou sombre de ton téléphone.</p>
        </Card>
      </Section>

      <Section id="services" title="Comptes et services">
        <Card>
          <div className="label mb-2">Intelligence artificielle</div>
          {aiKeyValue ? (
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">
                  Clé Gemini : <span className="text-fg-soft">{maskKey(aiKeyValue)}</span>
                </span>
                <Button
                  variant="tertiary"
                  size="sm"
                  onClick={async () => {
                    if (!(await confirmDialog({ title: 'Effacer la clé de ce téléphone ?', confirm: 'Effacer', danger: true }))) return
                    forgetAiKey()
                    setAiKeyValue(null)
                  }}
                >
                  Effacer
                </Button>
              </div>
              <p className="text-xs text-muted">
                Sert à la photo d'assiette, à la photo de produit et à l'analyse du physique. Ce mois-ci : {usage.photos} photo{usage.photos > 1 ? 's' : ''} analysée
                {usage.photos > 1 ? 's' : ''}, sans frais avec le palier gratuit de Google.
              </p>
            </div>
          ) : (
            <Collapsed summary="Photo d'assiette, photo de produit et analyse du physique par l'IA" action="Activer">
              <AiKeySetup onSaved={() => setAiKeyValue(aiKey())} />
            </Collapsed>
          )}
        </Card>
        <Card className="mt-3">
          <div className="label mb-2">Strava</div>
          {stravaOpen ? (
            <StravaSettings />
          ) : (
            <Collapsed summary="Publier tes séances sur ton feed Strava" action="Configurer">
              <StravaSettings />
            </Collapsed>
          )}
        </Card>
        <Card className="mt-3">
          <div className="label mb-2">Google Drive</div>
          {__NATIVE__ ? (
            <DriveSendSettings />
          ) : (
            <Collapsed summary="Voir ici les données de ton téléphone" action="Ouvrir">
              <DriveViewSettings />
            </Collapsed>
          )}
        </Card>
        {__NATIVE__ && (
          <Card className="mt-3">
            <div className="label mb-2">Health Connect</div>
            <HealthSettings />
          </Card>
        )}
        {offUser && (
          <Card className="mt-3">
            <div className="label mb-2">Open Food Facts</div>
            <div className="flex items-center justify-between gap-2 text-sm text-muted">
              <span>
                Compte utilisé pour tes contributions : <span className="text-fg-soft">{offUser}</span>
              </span>
              <Button
                variant="tertiary"
                size="sm"
                onClick={() => {
                  forgetOffAccount()
                  setOffUser(undefined)
                }}
              >
                Oublier
              </Button>
            </div>
          </Card>
        )}
      </Section>

      <Section id="donnees" title="Mes données">
        <Card className="space-y-2">
          <p className="text-sm text-muted">
            Tes données restent sur cet appareil, sauf si tu actives la copie Google Drive. Exporte-les de temps en temps ailleurs (Drive, mail…), et avant de changer de téléphone.
            Le fichier contient tous les profils.
          </p>
          {IS_NATIVE && <AutoBackup />}
          <p className="text-xs text-faint">{stored.lastBackupAt ? `Dernier export : ${formatShortDate(stored.lastBackupAt)}` : 'Aucun export pour le moment.'}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              onClick={async () => {
                await flush()
                await saveBackupFile(`audujlift-${toISODate()}.json`)
              }}
            >
              <Download size={18} /> Exporter
            </Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              <Upload size={18} /> Importer
            </Button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try {
                await flush()
                const backup = await readBackup(f)
                if (!(await confirmDialog({ title: 'Importer cette sauvegarde ?', message: describeRestore(backup), confirm: 'Importer', danger: true }))) return
                await restoreBackup(backup)
                void tidyPhotos().catch(() => {}) // miniatures des photos restaurées
                setRestored((n) => n + 1)
                toast('Sauvegarde restaurée ✓')
              } catch (err) {
                void alertDialog({ title: 'Import impossible', message: (err as Error).message })
              }
            }}
          />
        </Card>
      </Section>

      <Section id="a-propos" title="À propos">
        <Card className="space-y-3 text-sm text-muted">
          {IS_NATIVE ? (
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                Appli Android, version <b className="text-fg">{APP_VERSION}</b>
                {updateState && <span className="block">{updateState}</span>}
              </span>
              <Button
                size="sm"
                onClick={async () => {
                  setUpdateState('Vérification…')
                  const u = await checkForUpdate(true)
                  if (!u) return setUpdateState('Tu as la dernière version (ou pas de connexion).')
                  try {
                    await downloadAndInstall(u, (s) => setUpdateState(`Version ${u.version} : ${installStepLabel(s)}`))
                  } catch (e) {
                    setUpdateState(`Téléchargement dans l'appli impossible (${(e as Error).message}) : ouverture du navigateur.`)
                    window.open(u.url, '_blank')
                  }
                }}
              >
                Mettre à jour
              </Button>
            </div>
          ) : (
            // Conseil d'installation : sans objet dans l'appli Android, déjà installée
            <p className="flex gap-2">
              <Smartphone size={18} className="shrink-0 text-accent" />
              <span>
                Installe AudujLift sur ton écran d'accueil : sur iPhone, <b>Partager → Sur l'écran d'accueil</b> ; sur Android, menu <b>⋮ → Installer l'application</b>. Elle
                fonctionne aussi hors connexion.
              </span>
            </p>
          )}
          <p className="flex gap-2">
            <Info size={18} className="shrink-0 text-accent" />
            <span>
              Données alimentaires fournies par{' '}
              <a href="https://fr.openfoodfacts.org" target="_blank" rel="noreferrer" className="text-accent underline">
                Open Food Facts
              </a>{' '}
              (licence ODbL), la base collaborative et libre des produits alimentaires. Aliments génériques issus de la{' '}
              <a href="https://ciqual.anses.fr" target="_blank" rel="noreferrer" className="text-accent underline">
                table Ciqual 2025
              </a>{' '}
              de l'ANSES (licence CC-BY 4.0). Exercices, photos et consignes :{' '}
              <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noreferrer" className="text-accent underline">
                Free Exercise DB
              </a>{' '}
              (domaine public).
            </span>
          </p>
        </Card>
      </Section>
    </Page>
  )
}

/** Partie des réglages : titre + contenu, avec une ancre pour y sauter depuis le haut de la page. */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={`reglages-${id}`} className="scroll-mt-20">
      <SectionTitle>{title}</SectionTitle>
      {children}
    </section>
  )
}

/**
 * Appli Android : état du repos sur l'écran verrouillé (une notification avec le compte à rebours, puis « Repos terminé »).
 * Tout repose sur l'autorisation des notifications : la ligne dit où on en est et permet de l'accorder.
 */
function LockScreenRest() {
  const [status, setStatus] = useState<NativeRestStatus | null>(null)
  useEffect(() => {
    if (!nativeRest) return
    const native = nativeRest
    const refresh = () => void native.status().then(setStatus, () => {})
    refresh()
    // Au retour des réglages d'Android, l'autorisation a pu changer
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])
  if (!nativeRest || !status) return null
  const native = nativeRest
  const allow = async () => {
    const asked = Date.now()
    const s = await native.requestPermission()
    setStatus(s)
    // Réponse immédiate et toujours refusé : Android n'affiche plus sa demande, il faut passer par ses réglages
    if (!s.notifications && Date.now() - asked < 400) await native.openSettings()
  }
  return (
    <div className="flex items-center gap-3 py-1.5">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] text-fg">Repos sur l'écran verrouillé</span>
        <span className="block text-xs text-muted">
          {status.notifications
            ? 'Le compte à rebours reste visible téléphone verrouillé ; son et vibration à la fin du repos.'
            : 'Les notifications sont bloquées : autorise-les pour voir ton repos téléphone verrouillé.'}
        </span>
      </span>
      {status.notifications ? (
        <Button variant="tertiary" size="sm" onClick={() => void native.openSettings()}>
          Régler
        </Button>
      ) : (
        <Button variant="primary" size="sm" onClick={() => void allow()}>
          Autoriser
        </Button>
      )}
    </div>
  )
}

/** Appli Android : sauvegarde hebdomadaire de tous les profils dans le dossier Documents. */
function AutoBackup() {
  const auto = useAutoBackup()
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    if (await runAutoBackup(true)) toast('Sauvegarde enregistrée ✓')
    setBusy(false)
  }
  return (
    <div className="border-y border-line/60 py-1">
      <Toggle
        checked={!auto.off}
        onChange={setAutoBackup}
        label="Sauvegarde automatique"
        hint={`Chaque semaine, tous les profils dans Documents/${AUTO_BACKUP_FOLDER} (les ${AUTO_BACKUP_KEEP} dernières sont gardées).`}
      />
      {!auto.off && (
        <div className="flex items-center gap-3 pb-1">
          <span className={cn('min-w-0 flex-1 text-xs', auto.error ? 'text-danger' : 'text-faint')}>
            {auto.error ? `Échec : ${auto.error}` : auto.at ? `Dernière : ${formatShortDate(auto.at)}` : 'La première se fera après tes premières données.'}
          </span>
          <Button variant="tertiary" size="sm" disabled={busy} onClick={() => void run()}>
            {auto.error ? 'Réessayer' : 'Maintenant'}
          </Button>
        </div>
      )}
    </div>
  )
}

/** Réglage facultatif replié : une ligne de présentation, le détail se déplie à la demande. */
function Collapsed({ summary, action, children }: { summary: string; action: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm">
        <span className="text-muted">{summary}</span>
        <span className="shrink-0 rounded-xl bg-raised px-3 py-2 font-medium text-fg group-open:hidden">{action}</span>
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  )
}
