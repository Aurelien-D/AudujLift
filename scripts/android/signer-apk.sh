#!/usr/bin/env bash
# Signe un APK, puis contrôle le résultat : bonne clé, bonne appli, bon numéro de version.
# Usage : signer-apk.sh <apk non signé> <apk signé> <version attendue>
# Utilisé par .github/workflows/apk.yml. La clé arrive par des variables d'environnement (secrets GitHub).
set -euo pipefail

non_signe=$1
signe=$2
version=$3

# Certificat d'origine d'AudujLift. Avec une autre clé, les téléphones refuseraient la mise à jour.
empreinte=${EMPREINTE_ATTENDUE:-39a53fa89826958e13b98a069c80a6ac22879c70d335e139ef2aa8efada32dfc}

erreur() {
  echo "::error::$1"
  rm -f "$signe"
  exit 1
}

for nom in ANDROID_KEYSTORE_BASE64 ANDROID_KEYSTORE_PASSWORD ANDROID_KEY_ALIAS; do
  [ -n "${!nom:-}" ] || erreur "Secret GitHub manquant : $nom (voir le README, « Clé de signature sur GitHub »)"
done
# Souvent, la clé a le même mot de passe que le fichier qui la contient
export ANDROID_KEY_PASSWORD=${ANDROID_KEY_PASSWORD:-$ANDROID_KEYSTORE_PASSWORD}

outils=$(find "${ANDROID_HOME:?}/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT

base64 --decode --ignore-garbage <<<"$ANDROID_KEYSTORE_BASE64" >"$temp/cle" 2>/dev/null || erreur "ANDROID_KEYSTORE_BASE64 est illisible : recopie-le en entier"

"$outils/zipalign" -f -P 16 4 "$non_signe" "$temp/aligne.apk"
"$outils/apksigner" sign --ks "$temp/cle" --ks-pass env:ANDROID_KEYSTORE_PASSWORD --ks-key-alias "$ANDROID_KEY_ALIAS" --key-pass env:ANDROID_KEY_PASSWORD \
  --out "$temp/signe.apk" "$temp/aligne.apk" || erreur "Signature impossible : vérifie la clé, son alias et ses mots de passe"

certificats=$("$outils/apksigner" verify --print-certs "$temp/signe.apk") || erreur "La signature de l'APK n'est pas valide"
trouvee=$(sed -n 's/.*certificate SHA-256 digest: *\([0-9a-f]\{64\}\).*/\1/p' <<<"$certificats" | sort -u)
[ "$trouvee" = "$empreinte" ] || erreur "Ce n'est pas la clé d'origine d'AudujLift (empreinte ${trouvee:-introuvable}). APK refusé."

IFS=. read -r majeur mineur correctif <<<"$version"
attendu="package: name='app.audujlift' versionCode='$((majeur * 10000 + mineur * 100 + correctif))' versionName='$version'"
infos=$("$outils/aapt2" dump badging "$temp/signe.apk")
infos=${infos%%$'\n'*}
[[ $infos == "$attendu"* ]] || erreur "L'APK n'est pas celui de la version $version : $infos"

mv "$temp/signe.apk" "$signe"
echo "APK $version signé avec la clé d'origine et contrôlé."
