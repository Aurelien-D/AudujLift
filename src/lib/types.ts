// ---------- Entraînement ----------

export type MuscleGroup =
  | 'pectoraux'
  | 'dos'
  | 'epaules'
  | 'biceps'
  | 'triceps'
  | 'avant-bras'
  | 'abdos'
  | 'quadriceps'
  | 'ischios'
  | 'fessiers'
  | 'mollets'
  | 'trapezes'
  | 'lombaires'
  | 'adducteurs'
  | 'cardio'
  | 'corps-entier'

export type Equipment =
  'barre' | 'halteres' | 'machine' | 'poulie' | 'poids-du-corps' | 'kettlebell' | 'barre-ez' | 'smith' | 'elastique' | 'medecine-ball' | 'swiss-ball' | 'autre'

export type ExerciseCategory = 'force' | 'powerlifting' | 'halterophilie' | 'strongman' | 'plyometrie' | 'cardio' | 'etirement'

/** Comment une série est mesurée */
export type ExerciseKind = 'weight_reps' | 'bodyweight' | 'duration' | 'cardio'

export interface Exercise {
  id: string
  name: string
  muscle: MuscleGroup
  secondary: MuscleGroup[]
  equipment: Equipment
  kind: ExerciseKind
  /** Ratio e1RM / poids de corps correspondant au rang « Platine » (homme). Absent = pas de rang. */
  standard?: number
  custom?: boolean
  notes?: string
  /** Exercice de la sélection de base (mis en avant dans les listes) */
  core?: boolean
  category?: ExerciseCategory
  level?: 'debutant' | 'intermediaire' | 'expert'
  /** Identifiant dans Free Exercise DB (photos et consignes) */
  ref?: string
  /** Photo prise par l'utilisateur (data URL JPEG), prioritaire sur les photos de la bibliothèque */
  photo?: string
  /** Exercice dont on reprend les consignes (variante créée à partir d'un exercice de la bibliothèque) */
  guideId?: string
  /** Palier de charge choisi (kg). Absent : automatique, selon le matériel et la charge */
  loadStep?: number
}

export type SetType = 'warmup' | 'normal' | 'drop' | 'failure'

export interface SetData {
  type: SetType
  weight?: number // kg (lest pour exercices au poids du corps)
  reps?: number
  duration?: number // secondes
  distance?: number // km
  rpe?: number
}

export interface WorkoutSet extends SetData {
  done: boolean
  completedAt?: number
}

/** Fourchette de reps (« 8 à 12 ») : les reps montent d'abord, puis la charge */
export interface RepRange {
  min: number
  max: number
}

export interface RoutineExercise {
  uid: string
  exerciseId: string
  sets: SetData[]
  restSec: number
  notes?: string
  supersetId?: string
  /** Objectif des séries normales ; `reps` y vaut alors le bas de la fourchette */
  repRange?: RepRange
}

export interface Routine {
  id: string
  name: string
  folder?: string
  exercises: RoutineExercise[]
  createdAt: number
  updatedAt: number
  lastUsedAt?: number
  /** Rang choisi par glisser-déposer (absent : nouvelle routine, affichée en tête) */
  order?: number
  /** Ami qui a partagé cette routine */
  sharedBy?: string
}

/** Ami (personne avec qui on échange des routines par lien) */
export interface Friend {
  id: string
  name: string
  /** Routines reçues de cet ami */
  received: number
  /** Routines envoyées à cet ami (estimation : chaque partage nommé) */
  sent: number
  lastAt: number
  createdAt: number
}

export interface WorkoutExercise {
  uid: string
  exerciseId: string
  sets: WorkoutSet[]
  restSec: number
  notes?: string
  supersetId?: string
  /** Charge augmentée automatiquement (toutes les reps réussies la dernière fois) */
  progression?: { from: number; to: number }
  repRange?: RepRange
  /** Semaine allégée en cours : charge plafonnée (kg) */
  deload?: number
}

export interface Workout {
  id: string
  name: string
  routineId?: string
  status: 'active' | 'done'
  startedAt: number
  endedAt?: number
  exercises: WorkoutExercise[]
  notes?: string
  /** Poids de corps au moment de la séance (pour les rangs) */
  bodyweight?: number
  /** Activité Strava créée à partir de cette séance */
  stravaId?: number
}

// ---------- Nutrition ----------

export interface Nutrients {
  kcal: number
  protein: number
  carbs: number
  fat: number
  sugar?: number
  fiber?: number
  saturatedFat?: number
  salt?: number
}

export interface Food {
  id: string
  source: 'off' | 'custom' | 'ciqual'
  barcode?: string
  name: string
  brand?: string
  imageUrl?: string
  /** Photos prises par l'utilisateur (data URL JPEG) : dans la table `images`, présentes ici seulement à l'édition et dans les sauvegardes */
  photos?: string[]
  /** Miniature de la première photo (data URL), affichée dans les listes */
  thumb?: string
  /** Valeurs pour 100 g / 100 ml */
  per100: Nutrients
  unit: 'g' | 'ml'
  servingSize?: number
  servingLabel?: string
  nutriscore?: string
  favorite?: boolean
  lastUsedAt?: number
  /** Dernière quantité consommée (proposée par défaut la fois suivante) */
  lastQuantity?: number
  /** Date d'envoi à Open Food Facts (produit créé par l'utilisateur) */
  offSubmittedAt?: number
  /** Recette : l'aliment est calculé à partir de ses ingrédients */
  recipe?: Recipe
  createdAt: number
}

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack'

export interface FoodEntry {
  id: string
  date: string // YYYY-MM-DD
  meal: Meal
  foodId?: string
  name: string
  brand?: string
  quantity: number // g ou ml ; 0 pour un ajout rapide
  unit: 'g' | 'ml'
  nutrients: Nutrients // pour la quantité consommée
  createdAt: number
}

export interface DayLog {
  date: string
  waterMl: number
  /** Type de journée choisi à la main (sinon : entraînement si une séance a eu lieu) */
  dayType?: 'training' | 'rest'
}

export interface RecipeIngredient {
  foodId?: string
  name: string
  brand?: string
  /** Quantité crue (g ou ml) */
  quantity: number
  unit: 'g' | 'ml'
  /** Valeurs pour 100 g/ml au moment de l'ajout */
  per100: Nutrients
}

export interface Recipe {
  ingredients: RecipeIngredient[]
  portions: number
  /** Poids total après cuisson (g) ; sinon somme des ingrédients */
  cookedWeight?: number
}

/** Article de la liste de courses */
export interface ShoppingItem {
  id: string
  /** Clé de regroupement (aliment ou nom normalisé) */
  key: string
  name: string
  quantity?: number
  unit?: 'g' | 'ml'
  checked: boolean
  createdAt: number
}

/** Repas favori : un ensemble d'aliments à ajouter en un geste */
export interface SavedMeal {
  id: string
  name: string
  items: Omit<FoodEntry, 'id' | 'date' | 'meal' | 'createdAt'>[]
  createdAt: number
  lastUsedAt?: number
}

/** Mensurations (cm), toutes optionnelles */
export interface Measurement {
  id: string
  date: string
  waist?: number
  chest?: number
  hips?: number
  arm?: number
  thigh?: number
  calf?: number
  neck?: number
  shoulders?: number
  bodyFat?: number
}

export interface ProgressPhoto {
  id: string
  date: string
  pose: 'front' | 'side' | 'back'
  /** JPEG compressé (data URL) */
  dataUrl: string
  createdAt: number
}

/** Photo de progression telle qu'enregistrée : miniature seulement, l'original est dans la table `images`. */
export type StoredPhoto = Omit<ProgressPhoto, 'dataUrl'> & { thumb?: string }

/** Appréciation visuelle d'un groupe musculaire par l'IA */
export interface BodyAreaNote {
  area: string
  /** 1 (peu développé) à 5 (très développé) ; 0 si la zone n'est pas visible */
  score: number
  comment: string
}

/** Analyse du physique par l'IA à partir de photos : une estimation visuelle, pas une mesure. */
export interface BodyAnalysis {
  id: string
  date: string
  createdAt: number
  /** Photos de progression utilisées (peuvent avoir été supprimées depuis) */
  photoIds: string[]
  /** Poids au moment de l'analyse (kg) */
  weight?: number
  /** Fourchette estimée de masse grasse (%) */
  bodyFatLow: number
  bodyFatHigh: number
  summary: string
  areas: BodyAreaNote[]
  strengths: string[]
  improvements: string[]
  posture: string
  advice: string[]
  /** Évolution par rapport à l'analyse précédente (vide pour la première) */
  progress: string
  note: string
}

export interface BodyWeight {
  id: string
  date: string
  weight: number
  /** Pesée de la balance, reçue de Health Connect (absent : saisie à la main) */
  source?: 'health'
}

/** Données d'un jour reçues de Health Connect. */
export interface HealthDay {
  date: string
  steps?: number
  /** Nuit terminée ce jour-là, siestes comprises (minutes) */
  sleepMin?: number
  /** Pesée supprimée par l'utilisateur : ne plus la reprendre de la balance */
  weightIgnored?: boolean
}

// ---------- Profil / réglages ----------

export type Sex = 'male' | 'female'
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active'
export type Goal = 'cut' | 'maintain' | 'bulk'

export interface Settings {
  name: string
  sex: Sex
  birthYear: number
  heightCm: number
  activity: Activity
  goal: Goal
  /** Physique visé, décrit librement (« Henry Cavill dans Man of Steel ») : transmis à l'IA lors des analyses */
  physiqueGoal?: string
  goals: { kcal: number; protein: number; carbs: number; fat: number; waterMl: number }
  defaultRestSec: number
  weeklyWorkoutGoal: number
  barWeight: number
  availablePlates: number[]
  onboarded: boolean
  /** Garder l'écran allumé pendant une séance */
  keepAwake: boolean
  /** Proposer de noter l'effort (RPE) après chaque série */
  askRpe: boolean
  /** Surcharge progressive automatique */
  autoProgression: boolean
  /** Objectifs distincts les jours de repos (les objectifs principaux valent pour les jours d'entraînement) */
  splitGoals: boolean
  restGoals: { kcal: number; protein: number; carbs: number; fat: number }
  /** Dernier export de sauvegarde (timestamp) */
  lastBackupAt?: number
  /** Suggestion d'ajustement des calories masquée jusqu'à… */
  tdeeSnoozeUntil?: number
  /** Semaines allégées programmées : charge plafonnée par exercice jusqu'à une date */
  deloads?: Record<string, { weight: number; until: number }>
  /** Alertes de stagnation ignorées (date), par exercice */
  stagnationDismissed?: Record<string, number>
}
