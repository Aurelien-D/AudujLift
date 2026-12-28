# AudujLift 🏋️‍♂️🥗

Application web (PWA installable sur téléphone) de suivi **musculation** et **nutrition**, inspirée de Liftoff, Hevy, Strong, MacroFactor et Yazio.

## Fonctionnalités

### Musculation
- **Routines** personnalisées (dossiers, séries cibles, temps de repos, notes, supersets) + **programmes prêts à l'emploi** : Push/Pull/Legs, Haut/Bas, Full Body.
- **Export du programme** (toutes les routines, un dossier ou une seule, avec ou sans les dernières charges) : texte à envoyer ou à copier, ou tableau pour Excel.
- **Bibliothèque de 884 exercices en français** avec **photos et consignes d'exécution** (Free Exercise DB, domaine public) : musculation, powerlifting, haltérophilie, pliométrie, cardio, étirements ; filtres par muscle et par matériel ; création d'exercices perso. Types de mesure : poids × reps, poids du corps (+ lest), durée, cardio (distance + durée).
- **Séance en direct** : chrono, colonne « Précédent » (valeurs de la dernière séance, un tap pour les reprendre), types de séries (échauffement, normale, dégressive, échec), validation d'une série → **minuteur de repos** automatique (±15 s ou durée libre, vibration, son, notification ; dans l'appli Android, le compte à rebours reste visible sur l'écran verrouillé), supersets, remplacement/réorganisation d'exercices, **calculateur de disques**. La séance est sauvegardée en continu (rien n'est perdu si l'appli est fermée).
- **Fin de séance** : récap (durée, volume, séries), **records personnels battus** 🏆, mise à jour de la routine en un tap.
- **Historique** avec calendrier mensuel, modification des séances passées.
- **Progression automatique** : la charge monte quand toutes les reps visées sont réussies, d'un palier propre à chaque exercice (1 kg pour une charge légère sans barre, sinon 2,5 kg, ou un palier au choix). Avec une **fourchette de reps** (8 à 12), les reps montent d'abord, puis la charge.
- **Fiche exercice** : 1RM estimé (Epley), charge max, meilleur volume, tableau des RM 1→12, courbes de progression.
- **Rangs façon Liftoff** (Fer → Bronze → … → Titan → Légende) par exercice, par groupe musculaire et global, basés sur le ratio force / poids de corps.
- **Régularité** : objectif de séances par semaine et série de semaines 🔥.

### Nutrition
- Journal par repas (petit-déj, déjeuner, collations, dîner), anneau des calories restantes et barres de macros.
- **Scan de code-barres** avec la caméra (API native sur Android/Chrome, ZXing sur iPhone) relié à **[Open Food Facts](https://fr.openfoodfacts.org)**, la base alimentaire libre et collaborative (excellente couverture en France), + saisie manuelle du code.
- **Recherche** : ~3 400 **aliments génériques de la table Ciqual 2025 (ANSES)** et les **40 000 produits de marque les plus scannés en France** (Open Food Facts) embarqués dans l'appli — recherche et scan instantanés, même hors connexion — complétés en ligne par toute la base Open Food Facts (plus de 3 millions de produits).
- **Création d'aliment avec photos** du paquet et de l'étiquette, et **lecture automatique du tableau nutritionnel (OCR)** qui pré-remplit kcal, protéines, glucides, sucres, lipides, AGS, fibres et sel — avec contrôle de cohérence.
- Portions, favoris, récents, **ajout rapide** (kcal/macros), copie du repas de la veille, suivi de **l'hydratation**, Nutri-Score.
- **Calcul des besoins** (Mifflin-St Jeor × activité, objectif sèche/maintien/masse) et proposition de macros.

### Progrès
- Courbe du **poids de corps** (moyenne 7 jours, évolution hebdo), rangs, statistiques (séances/semaine, séries par muscle sur 30 jours, moyennes nutrition).

## Profils
Plusieurs personnes peuvent utiliser l'appli sur le même appareil : avatar en haut de l'accueil (ou Profil → Profil actif) pour **ajouter / changer de profil**. Chaque profil a sa propre base de données (séances, routines, journal, poids, objectifs) : aucun risque d'écraser les données de l'autre. Sur deux téléphones différents, les données sont de toute façon séparées.

## Données & confidentialité
Tout est stocké **localement sur l'appareil** (IndexedDB) : pas de compte ni de serveur (sauf la copie Google Drive, si tu l'actives). **Export/import JSON** de tous les profils depuis l'onglet Profil, pour sauvegarder ou changer de téléphone. L'appli Android enregistre aussi une **sauvegarde automatique** chaque semaine dans `Documents/AudujLift` (les 3 dernières sont gardées). L'appli fonctionne hors connexion (sauf recherche/scan Open Food Facts) ; les photos des exercices de tes routines sont téléchargées d'avance, hors réseau mobile.

Les accès personnels (clé Gemini, Strava, Open Food Facts) ne sont ni dans l'export ni, dans l'appli Android, dans la sauvegarde Google du téléphone : sur un nouveau téléphone, il faut les saisir à nouveau.

**Health Connect** (appli Android, facultatif) : Profil → Health Connect récupère les pas, le sommeil et les pesées des 30 derniers jours, puis à chaque ouverture. Lecture seule, pour un seul profil par téléphone ; une pesée saisie à la main n'est jamais remplacée.

**Google Drive** (facultatif) : l'appli Android envoie une copie de tous les profils, photos comprises si on le souhaite, dans un dossier de ton Google Drive réservé à AudujLift ; le site l'affiche sur un PC, en lecture seule. Dans un seul sens : rien n'est relu depuis Drive par le téléphone. Réglage : [docs/google-drive.md](docs/google-drive.md).

## Développement

```bash
npm install
npm run dev      # serveur de dev
npm test         # tests unitaires (Vitest)
npm run build    # build de production (dist/)
npm run format   # Prettier
```

Données embarquées et licences : voir `src/data/README.md`.

Stack : React 19 + TypeScript, Vite, Tailwind CSS 4, Dexie (IndexedDB), Recharts, ZXing, Tesseract.js, vite-plugin-pwa.

> La caméra (scan, photos) nécessite **HTTPS** — c'est le cas sur GitHub Pages.

## Mise en ligne (GitHub Pages)
Le workflow `.github/workflows/deploy.yml` publie l'appli à chaque push sur `main`.
Une seule fois : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
L'appli est ensuite disponible sur `https://<utilisateur>.github.io/<dépôt>/`. Sur téléphone : *Partager → Sur l'écran d'accueil* (iPhone) ou *⋮ → Installer l'application* (Android).

## Appli Android (APK)

L'appli Android embarque le site compilé dans une coquille native (Capacitor, dossier `android/`). Contrairement au site, elle ne se met pas à jour toute seule : elle lit `android/version.json` sur le site et, si la version y est plus récente, propose de télécharger `android/AudujLift.apk`.

### Publier une version depuis GitHub (sans PC)

1. Sur une branche, montez `version` dans `package.json` et `package-lock.json`, mettez le même numéro dans `public/android/version.json` avec une phrase dans `notes`, puis ouvrez une pull request.
2. **Actions → APK Android → Run workflow**, en choisissant cette branche (pas `main`).
3. L'APK signé et contrôlé est ajouté à la branche. Installez-le par-dessus l'appli pour l'essayer (lien dans le résumé de l'exécution).
4. Fusionnez la pull request : les téléphones se voient proposer la mise à jour.

L'APK est refusé s'il n'est pas signé avec la clé d'origine ou si les numéros de version ne concordent pas.

### Clé de signature sur GitHub (une seule fois)

1. **Settings → Environments → New environment** : `signature-apk`. Facultatif : cochez **Required reviewers** et ajoutez-vous (en laissant **Prevent self-review** décoché) pour que chaque signature attende votre accord. Sans cela, toute personne qui peut écrire dans le dépôt peut faire signer un APK.
2. Dans cet environnement (et non dans les secrets du dépôt), ajoutez quatre **Environment secrets** :

   | Nom | Valeur |
   |---|---|
   | `ANDROID_KEYSTORE_BASE64` | la clé en texte : `base64 -w0 audujlift.jks \| clip` dans Git Bash, puis coller |
   | `ANDROID_KEYSTORE_PASSWORD` | `storePassword` de `keystore.properties` |
   | `ANDROID_KEY_ALIAS` | `keyAlias` |
   | `ANDROID_KEY_PASSWORD` | `keyPassword` |

La suite décrit la fabrication sur un PC, qui reste possible.

### Prérequis (une seule fois par PC)

Le dépôt est cloné dans `outils\AudujLift`. À côté de lui, hors du dépôt :

- `outils\_tools\node24` : Node 24 portable. Capacitor refuse les versions plus anciennes.
- `outils\_tools\android-sdk` : SDK Android (platform-tools, build-tools 37, plateforme Android 36), licences acceptées.
- Un JDK 21 ou plus, dans le `PATH`.
- `outils\_cles\AudujLift-ancienne\` : la **clé d'origine** (`audujlift.jks` et `keystore.properties`).

Dans `android/` (ces fichiers sont ignorés par git) :

- `local.properties` contient `sdk.dir=C:/Users/<session>/outils/_tools/android-sdk`. Utilisez des barres `/`, pas `\`.
- `keystore.properties` : copie de celui de `_cles\AudujLift-ancienne`, avec `storeFile` qui pointe vers `audujlift.jks`.

### Clé de signature

Signez toujours avec la clé d'origine. Son certificat (CN=AudujLift) a pour empreinte SHA-256 `39a53fa89826958e13b98a069c80a6ac22879c70d335e139ef2aa8efada32dfc`.

Avec une autre clé, le téléphone refuse la mise à jour. Il faudrait alors désinstaller l'appli, et ses données seraient perdues.

La clé ne doit jamais entrer dans le dépôt, qui est public. Sur GitHub, sa seule place est l'environnement `signature-apk`. Ne la donnez pas non plus à une session dans le cloud.

### Publier une version

Lancez les étapes dans **Git Bash**. `npm run android:sync` échoue sous cmd et PowerShell, à cause de la syntaxe `NATIVE=1`.

1. Dans `package.json`, montez `version`. Elle donne le nom et le code de version de l'APK.
2. Compilez et synchronisez :

   ```bash
   export PATH=/c/Users/<session>/outils/_tools/node24:$PATH
   npx tsc -b
   NATIVE=1 npx vite build
   node -e "require('fs').rmSync('dist-native/android',{recursive:true,force:true})"
   npx cap sync android
   git checkout -- android/capacitor.settings.gradle android/app/capacitor.build.gradle   # cap sync n'y change que des espaces
   ```

3. Fabriquez l'APK signé :

   ```bash
   cd android && ./gradlew clean assembleRelease --no-daemon -q && cd ..
   ```

   L'APK est créé dans `android/app/build/outputs/apk/release/app-release.apk`.
4. Vérifiez la signature :

   ```bash
   ../_tools/android-sdk/build-tools/37.0.0/apksigner.bat verify --print-certs android/app/build/outputs/apk/release/app-release.apk
   ```

   Le `SHA-256 digest` affiché doit être l'empreinte ci-dessus. Sinon, ne publiez pas.
5. Copiez l'APK dans `public/android/AudujLift.apk`.
6. Dans `public/android/version.json`, mettez le même numéro de version et une phrase dans `notes`. La bannière de mise à jour affiche cette phrase.
7. Ouvrez une pull request, puis fusionnez-la dans `main`.

   Le workflow publie le site. Les téléphones voient la nouvelle version, puis téléchargent et installent la mise à jour dans l'appli.

La signature peut aussi passer par des variables d'environnement, au lieu de `android/keystore.properties` : `ANDROID_KEYSTORE_FILE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
