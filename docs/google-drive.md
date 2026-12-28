# Voir AudujLift sur un PC avec Google Drive

Le téléphone envoie une copie de tes données dans ton Google Drive. Le site AudujLift l'affiche sur ton PC, en lecture seule.

À faire une seule fois, sur un PC, avec **le même compte Google** que celui du téléphone. Compte une dizaine de minutes. C'est gratuit.

## 1. Créer le projet Google et le client Web

1. Ouvre la [page du mode Personnel](https://console.cloud.google.com/auth/overview/personal) de Google Cloud. Accepte les conditions si Google les affiche.
2. Laisse Google créer un **nouveau projet** en mode Personnel. Ce mode est réservé à ton compte et ne peut plus être changé ensuite.
3. Type d'application : **Application Web**.
4. **Origines JavaScript autorisées** : ajoute `https://aurelien-d.github.io`, sans barre oblique à la fin.
5. Laisse les URI de redirection vides, puis valide.
6. Copie l'**ID client**. Il finit par `.apps.googleusercontent.com`. Le « code secret » ne sert pas : ne le colle nulle part.

## 2. Ajouter le client Android

1. Dans le même projet, ouvre [Clients](https://console.cloud.google.com/auth/clients), puis **Créer un client**.
2. Type d'application : **Android**.
3. Nom du package : `app.audujlift`
4. Empreinte SHA-1 :

   ```
   57:7E:42:5A:8A:94:43:D5:2D:7F:7A:25:5F:EB:29:68:76:B4:20:EB
   ```

5. Valide. Il n'y a rien à copier : Google reconnaît l'appli à sa signature.

## 3. Activer Google Drive

Ouvre la page de l'[API Google Drive](https://console.cloud.google.com/apis/library/drive.googleapis.com), vérifie que ton projet est sélectionné en haut, puis appuie sur **Activer**.

Google peut mettre de quelques minutes à quelques heures à prendre ces réglages en compte.

## 4. Sur le téléphone

Dans l'appli Android (version 1.4.0 ou plus) : **Profil → Google Drive → Synchroniser avec Google Drive**. Choisis ton compte et accepte l'accès.

L'appli envoie ensuite les changements toute seule quand elle est ouverte, mais jamais pendant une séance : la séance part une fois terminée.

## 5. Sur le PC

1. Ouvre [AudujLift](https://aurelien-d.github.io/AudujLift/) dans Chrome ou Edge.
2. **Profil → Google Drive → Ouvrir**, colle l'ID client Web, puis **Continuer**.
3. Appuie sur **Voir les données de mon téléphone** et connecte-toi à Google.

Ensuite, **Actualiser**, en haut de chaque page, récupère la dernière copie. Google redemande une connexion environ toutes les heures.

## Bon à savoir

- **Accès limité :** AudujLift ne voit que son propre dossier, caché dans ton Drive. Il ne voit aucun autre fichier.
- **Pas de chiffrement ajouté :** poids, repas, sommeil et photos sont protégés par ton compte Google, sans mot de passe en plus.
- **PC personnel uniquement :** la copie reste dans le navigateur jusqu'à **Profil → Quitter et effacer la copie de ce PC**.
- **Ce n'est pas une sauvegarde :** l'appli ne sait pas restaurer un téléphone depuis cette copie. Garde la sauvegarde automatique ou l'export.

## En cas de problème

| Message | Que faire |
| --- | --- |
| Google ne reconnaît pas l'appli | Vérifie le nom du package et l'empreinte SHA-1 de l'étape 2. |
| `origin_mismatch` | Vérifie l'adresse de l'étape 1, sans barre oblique à la fin. |
| `client_user_mismatch` | Utilise le compte Google qui a créé le projet. |
| L'API Google Drive n'est pas activée | Refais l'étape 3 dans le bon projet. |
| Aucune copie dans ce Google Drive | Lance d'abord un envoi depuis le téléphone, avec le même compte. |
