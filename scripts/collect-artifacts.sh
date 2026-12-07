#!/usr/bin/env bash
# Rassemble les installateurs produits par `tauri build` sous des noms stables,
# sans espaces (GitHub remplace les espaces des noms d'assets par des points).
#
# Usage :
#   scripts/collect-artifacts.sh <bundle_dir> <out_dir> <version> <label> <kind> [updater]
#
#   bundle_dir : dossier "bundle" de Tauri (ex. src-tauri/target/release/bundle)
#   out_dir    : dossier de sortie (créé si besoin)
#   version    : X.Y.Z
#   label      : linux-amd64 | windows-x64 | macos-arm64 | macos-x64
#   kind       : linux | windows | macos
#   updater    : "true" pour exiger aussi les signatures (.sig) de mise à jour
#
# Nommage : nova-launcher_<version>_<label><suffixe>
#   Linux   : .deb + .AppImage
#   Windows : -setup.exe (NSIS) et .msi (WiX)
#   macOS   : .dmg (+ .app.tar.gz pour l'updater)
#
# Échoue si un fichier attendu est absent ou ambigu.

set -euo pipefail

if [[ $# -lt 5 ]]; then
  echo "Usage: $0 <bundle_dir> <out_dir> <version> <label> <kind> [updater]" >&2
  exit 2
fi

bundle_dir=$1
out_dir=$2
version=$3
label=$4
kind=$5
updater=${6:-false}
base="nova-launcher_${version}_${label}"

mkdir -p "$out_dir"

fail() {
  echo "::error title=Artefact introuvable::$*"
  echo "Contenu de ${bundle_dir} :" >&2
  find "$bundle_dir" -maxdepth 3 -print 2>/dev/null | sed 's/^/  /' >&2 || true
  exit 1
}

# take <subdir> <pattern> <suffixe> : copie exactement un fichier sous le nom normalisé.
take() {
  local subdir=$1 pattern=$2 suffix=$3
  local dir="${bundle_dir}/${subdir}"
  local -a found=()
  if [[ -d "$dir" ]]; then
    while IFS= read -r -d '' f; do found+=("$f"); done \
      < <(find "$dir" -maxdepth 1 -type f -name "$pattern" -print0)
  fi
  if [[ ${#found[@]} -ne 1 ]]; then
    fail "Attendu : 1 fichier '${pattern}' dans ${dir}, trouvé : ${#found[@]}."
  fi
  cp -- "${found[0]}" "${out_dir}/${base}${suffix}"
  echo "  ${found[0]##*/}  ->  ${base}${suffix}"
}

echo "Collecte des artefacts (${kind}, ${label}, v${version})"
case "$kind" in
  linux)
    take deb '*.deb' '.deb'
    take appimage '*.AppImage' '.AppImage'
    ;;
  windows)
    take nsis '*-setup.exe' '-setup.exe'
    take msi '*.msi' '.msi'
    if [[ "$updater" == "true" ]]; then
      take nsis '*-setup.exe.sig' '-setup.exe.sig'
      take msi '*.msi.sig' '.msi.sig'
    fi
    ;;
  macos)
    take dmg '*.dmg' '.dmg'
    if [[ "$updater" == "true" ]]; then
      take macos '*.app.tar.gz' '.app.tar.gz'
      take macos '*.app.tar.gz.sig' '.app.tar.gz.sig'
    fi
    ;;
  *)
    echo "Type inconnu : ${kind}" >&2
    exit 2
    ;;
esac

# --- Empreintes et rapport lisible ------------------------------------------------------
if command -v sha256sum >/dev/null 2>&1; then
  sha() { sha256sum "$1" | cut -d' ' -f1; }
else
  sha() { shasum -a 256 "$1" | cut -d' ' -f1; }
fi

echo
echo "Fichiers produits :"
summary="### Artefacts ${label}"$'\n\n'"| Fichier | Taille | SHA-256 |"$'\n'"|---|---|---|"$'\n'
for f in "$out_dir"/*; do
  name=${f##*/}
  size=$(wc -c < "$f" | tr -d ' ')
  hash=$(sha "$f")
  printf '  %-60s %12s octets  %s\n' "$name" "$size" "$hash"
  summary+="| \`${name}\` | ${size} o | \`${hash}\` |"$'\n'
done

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  printf '%s\n' "$summary" >> "$GITHUB_STEP_SUMMARY"
fi
