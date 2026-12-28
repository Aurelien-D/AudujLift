import Dexie, { type EntityTable } from 'dexie'
import { noteChange } from './changes'
import { toast } from './dialog'
import { DEFAULT_EXERCISES, libraryRowToExercise, type LibraryRow } from './exercises-data'
import { type StoredImage } from './image-store'
import { activeProfileId, dbNameFor } from './profiles'
import { READ_ONLY, VIEWER } from './viewer'
import type {
  BodyAnalysis,
  BodyWeight,
  DayLog,
  Exercise,
  Food,
  FoodEntry,
  Friend,
  HealthDay,
  Measurement,
  Routine,
  SavedMeal,
  Settings,
  ShoppingItem,
  StoredPhoto,
  Workout,
} from './types'

export const DEFAULT_SETTINGS: Settings = {
  name: '',
  sex: 'male',
  birthYear: 1995,
  heightCm: 178,
  activity: 'moderate',
  goal: 'maintain',
  goals: { kcal: 2500, protein: 150, carbs: 290, fat: 80, waterMl: 2500 },
  defaultRestSec: 120,
  weeklyWorkoutGoal: 3,
  barWeight: 20,
  availablePlates: [25, 20, 15, 10, 5, 2.5, 1.25],
  onboarded: false,
  keepAwake: true,
  askRpe: true,
  autoProgression: true,
  splitGoals: false,
  restGoals: { kcal: 2200, protein: 150, carbs: 220, fat: 80 },
}

interface SettingsRow {
  key: 'settings'
  value: Settings
}

export class AudujLiftDB extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>
  routines!: EntityTable<Routine, 'id'>
  workouts!: EntityTable<Workout, 'id'>
  foods!: EntityTable<Food, 'id'>
  entries!: EntityTable<FoodEntry, 'id'>
  days!: EntityTable<DayLog, 'date'>
  bodyweights!: EntityTable<BodyWeight, 'id'>
  settings!: EntityTable<SettingsRow, 'key'>
  meals!: EntityTable<SavedMeal, 'id'>
  measurements!: EntityTable<Measurement, 'id'>
  photos!: EntityTable<StoredPhoto, 'id'>
  images!: EntityTable<StoredImage, 'id'>
  health!: EntityTable<HealthDay, 'date'>
  shopping!: EntityTable<ShoppingItem, 'id'>
  friends!: EntityTable<Friend, 'id'>
  bodyAnalyses!: EntityTable<BodyAnalysis, 'id'>

  /** `readOnly` : copie du téléphone affichée sur un autre appareil, toute écriture est refusée. */
  constructor(name: string, readOnly = false) {
    super(name)
    this.version(1).stores({
      exercises: 'id, name, muscle, equipment, custom',
      routines: 'id, name, folder, updatedAt, lastUsedAt',
      workouts: 'id, status, startedAt, routineId',
      foods: 'id, barcode, name, source, favorite, lastUsedAt',
      entries: 'id, date, meal, foodId, createdAt',
      days: 'date',
      bodyweights: 'id, date',
      settings: 'key',
    })
    // v2 : repas favoris, mensurations, photos de progression (tables ajoutées, rien n'est modifié)
    this.version(2).stores({
      meals: 'id, name, lastUsedAt',
      measurements: 'id, date',
      photos: 'id, date',
    })
    // v3 : liste de courses
    this.version(3).stores({ shopping: 'id, key, checked, createdAt' })
    // v4 : amis (échanges de routines par lien)
    this.version(4).stores({ friends: 'id, name, lastAt' })
    // v5 : analyses du physique par l'IA (table ajoutée, rien n'est modifié)
    this.version(5).stores({ bodyAnalyses: 'id, date' })
    // v6 : photos rangées à part (table ajoutée ; les photos existantes y sont déplacées ensuite, voir photos.ts)
    this.version(6).stores({ images: 'id' })
    // v7 : pas et sommeil de Health Connect (table ajoutée, rien n'est modifié)
    this.version(7).stores({ health: 'date' })
    if (!readOnly)
      this.on('populate', (tx) => {
        tx.table('exercises').bulkAdd(DEFAULT_EXERCISES)
      })
    // Toutes les écritures passent par ici, quel que soit l'écran
    this.use({
      stack: 'dbcore',
      name: 'audujlift',
      create: (core) => ({
        ...core,
        table(tableName) {
          const table = core.table(tableName)
          return {
            ...table,
            async mutate(req) {
              if (readOnly) {
                toast(READ_ONLY)
                throw new Error(READ_ONLY)
              }
              const result = await table.mutate(req)
              noteChange(tableName)
              return result
            },
          }
        },
      }),
    })
  }
}

/** Base du profil actif */
export const db = new AudujLiftDB(dbNameFor(activeProfileId()), VIEWER)

/** Version de la bibliothèque d'exercices : l'incrémenter pour pousser de nouveaux exercices. */
const LIBRARY_VERSION = '2'
const libraryKey = (dbName: string) => `audujlift.exerciseLibrary.${dbName}`

/** À appeler quand la table des exercices est remplacée : la bibliothèque sera complétée au prochain `syncDefaultExercises`. */
export const forgetLibrarySync = (dbName: string) => localStorage.removeItem(libraryKey(dbName))

/**
 * Ajoute les exercices de la bibliothèque absents de la base du profil, et complète les exercices
 * de base déjà présents (photos, catégorie) sans écraser ce que l'utilisateur a modifié.
 */
export async function syncDefaultExercises() {
  const key = libraryKey(db.name)
  if (localStorage.getItem(key) === LIBRARY_VERSION) return
  const { default: rows } = await import('../data/exercise-library.json')
  const library = [...DEFAULT_EXERCISES, ...(rows as LibraryRow[]).map(libraryRowToExercise)]
  await db.transaction('rw', db.exercises, async () => {
    const existing = new Map((await db.exercises.toArray()).map((e) => [e.id, e]))
    await db.exercises.bulkAdd(library.filter((e) => !existing.has(e.id)))
    for (const e of DEFAULT_EXERCISES) {
      const cur = existing.get(e.id)
      if (cur && !cur.custom && !cur.ref) await db.exercises.update(e.id, { core: true, category: e.category, ref: e.ref })
    }
  })
  localStorage.setItem(key, LIBRARY_VERSION)
}

/** Modifie le journal d'un jour à partir de sa valeur en base : deux appuis rapides comptent bien tous les deux. */
export async function updateDay(date: string, change: (day: DayLog) => Partial<DayLog>) {
  await db.transaction('rw', db.days, async () => {
    const day = (await db.days.get(date)) ?? { date, waterMl: 0 }
    await db.days.put({ ...day, ...change(day) })
  })
}

export async function getSettings(d: AudujLiftDB = db): Promise<Settings> {
  const row = await d.settings.get('settings')
  return {
    ...DEFAULT_SETTINGS,
    ...row?.value,
    goals: { ...DEFAULT_SETTINGS.goals, ...row?.value?.goals },
    restGoals: { ...DEFAULT_SETTINGS.restGoals, ...row?.value?.restGoals },
  }
}

export async function saveSettings(patch: Partial<Settings>, d: AudujLiftDB = db) {
  // Dans une transaction : deux réglages enregistrés en même temps ne s'effacent pas l'un l'autre
  await d.transaction('rw', d.settings, async () => {
    const current = await getSettings(d)
    await d.settings.put({ key: 'settings', value: { ...current, ...patch } })
  })
}
