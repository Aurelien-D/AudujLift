import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { ActiveWorkoutBar } from './components/ActiveWorkoutBar'
import { BottomNav } from './components/BottomNav'
import { Dialogs } from './components/Dialogs'
import { ErrorBoundary } from './components/ErrorBoundary'
import { RestTimerBar } from './components/RestTimerBar'
import { startAutoBackup } from './lib/auto-backup'
import { syncDefaultExercises } from './lib/db'
import { startDriveSync } from './lib/drive-sync'
import { keepRoutinePhotos } from './lib/exercise-photos'
import { startHealthSync } from './lib/health'
import { tidyPhotos } from './lib/photos'
import { VIEWER } from './lib/viewer'
import Home from './pages/Home'

// Pages chargées à la demande pour alléger le premier affichage
const Profile = lazy(() => (VIEWER ? import('./pages/ViewerProfile') : import('./pages/Profile')))
const loadAddFood = () => import('./pages/nutrition/AddFood')
const loadNutrition = () => import('./pages/nutrition/Nutrition')
const loadWorkouts = () => import('./pages/workout/Workouts')
const AddFood = lazy(loadAddFood)
const FoodDetail = lazy(() => import('./pages/nutrition/FoodDetail'))
const FoodEditor = lazy(() => import('./pages/nutrition/FoodEditor'))
const Nutrition = lazy(loadNutrition)
const RecipeEditor = lazy(() => import('./pages/nutrition/RecipeEditor'))
const ShoppingList = lazy(() => import('./pages/nutrition/ShoppingList'))
const PlatePhoto = lazy(() => import('./pages/nutrition/PlatePhoto'))
const ProductPhoto = lazy(() => import('./pages/nutrition/ProductPhoto'))
const Friends = lazy(() => import('./pages/social/Friends'))
const ShareImport = lazy(() => import('./pages/social/ShareImport'))
const Progress = lazy(() => import('./pages/progress/Progress'))
const BodyAnalysis = lazy(() => import('./pages/progress/BodyAnalysis'))
const WeeklyRecap = lazy(() => import('./pages/progress/WeeklyRecap'))
const ActiveWorkout = lazy(() => import('./pages/workout/ActiveWorkout'))
const ExerciseDetail = lazy(() => import('./pages/workout/ExerciseDetail'))
const ExerciseLibrary = lazy(() => import('./pages/workout/ExerciseLibrary'))
const History = lazy(() => import('./pages/workout/History'))
const Programs = lazy(() => import('./pages/workout/Programs'))
const RoutineEditor = lazy(() => import('./pages/workout/RoutineEditor'))
const WorkoutDetail = lazy(() => import('./pages/workout/WorkoutDetail'))
const Workouts = lazy(loadWorkouts)

const ViewerBar = lazy(() => import('./components/ViewerBar'))

const TABS = ['/', '/workouts', '/nutrition', '/progress', '/profile']

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function Shell() {
  const { pathname } = useLocation()
  const inWorkout = pathname.startsWith('/workout/active')
  // Sens de la navigation, pour l'animation d'arrivée : écran plus profond, retour, ou changement d'onglet
  const navType = useNavigationType()
  const nav = navType === 'POP' ? 'pop' : navType === 'REPLACE' || TABS.includes(pathname) ? 'tab' : 'push'
  return (
    <div data-nav={nav}>
      <ScrollToTop />
      {VIEWER && (
        <Suspense fallback={null}>
          <ViewerBar />
        </Suspense>
      )}
      <ErrorBoundary key={pathname}>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/workouts" element={<Workouts />} />
            <Route path="/workouts/programs" element={<Programs />} />
            <Route path="/workouts/routine/:id" element={<RoutineEditor />} />
            <Route path="/workouts/history" element={<History />} />
            <Route path="/workouts/history/:id" element={<WorkoutDetail />} />
            <Route path="/workout/active" element={<ActiveWorkout />} />
            <Route path="/exercises" element={<ExerciseLibrary />} />
            <Route path="/exercises/:id" element={<ExerciseDetail />} />
            <Route path="/nutrition" element={<Nutrition />} />
            <Route path="/nutrition/add" element={<AddFood />} />
            <Route path="/nutrition/food/new" element={<FoodEditor />} />
            <Route path="/nutrition/food/:id/edit" element={<FoodEditor />} />
            <Route path="/nutrition/food/:id" element={<FoodDetail />} />
            <Route path="/nutrition/recipe/new" element={<RecipeEditor />} />
            <Route path="/nutrition/recipe/:id" element={<RecipeEditor />} />
            <Route path="/nutrition/shopping" element={<ShoppingList />} />
            <Route path="/nutrition/photo" element={<PlatePhoto />} />
            <Route path="/nutrition/product-photo" element={<ProductPhoto />} />
            <Route path="/friends" element={<Friends />} />
            <Route path="/share" element={<ShareImport />} />
            <Route path="/progress" element={<Progress />} />
            <Route path="/progress/body-analysis" element={<BodyAnalysis />} />
            <Route path="/recap" element={<WeeklyRecap />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
      {/* À l'accueil, la carte « Séance en cours » remplace le bandeau */}
      {!inWorkout && pathname !== '/' && <ActiveWorkoutBar />}
      <RestTimerBar raised={!inWorkout} aboveWorkoutBar={!inWorkout && pathname !== '/'} />
      {!inWorkout && <BottomNav />}
      <Dialogs />
    </div>
  )
}

export default function App() {
  useEffect(() => {
    // Copie du téléphone en lecture seule : rien à compléter ni à ranger dans ses bases
    if (!VIEWER) void syncDefaultExercises()
    void navigator.storage?.persist?.()
    // Après le démarrage, pour ne pas le ralentir
    const photos = setTimeout(() => void keepRoutinePhotos(), 5000)
    const thumbs = VIEWER ? undefined : setTimeout(() => void tidyPhotos().catch(() => {}), 1000)
    // Écrans les plus ouverts : prêts d'avance, pour passer d'un onglet à l'autre sans écran vide
    const screens = setTimeout(() => void Promise.allSettled([loadWorkouts(), loadNutrition(), loadAddFood()]), 500)
    const stopBackup = __NATIVE__ ? startAutoBackup() : undefined
    const stopHealth = __NATIVE__ ? startHealthSync() : undefined
    const stopDrive = __NATIVE__ ? startDriveSync() : undefined
    return () => {
      clearTimeout(photos)
      clearTimeout(thumbs)
      clearTimeout(screens)
      stopBackup?.()
      stopHealth?.()
      stopDrive?.()
    }
  }, [])
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  )
}
