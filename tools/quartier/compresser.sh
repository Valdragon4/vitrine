#!/bin/sh
# Compression du modèle de la boulangerie (voir README.md).
#   haute : couleurs 1024, normales et ORM 512, KTX2 ETC1S (mémoire GPU divisée par 4 à 6)
#   basse : couleurs 512, normales et ORM 256, JPEG (à cette taille, ETC1S pèse plus lourd à télécharger)
set -eu
SRC=$1; OUT=${2:-public/quartier}; T=$(mktemp -d)
G="npx -y @gltf-transform/cli@4.5.1"
for q in haute:1024:512 basse:512:256; do
  n=${q%%:*}; r=${q#*:}; big=${r%%:*}; small=${r##*:}
  $G resize "$SRC" "$T/1.glb" --width "$big" --height "$big"
  $G resize "$T/1.glb" "$T/2.glb" --width "$small" --height "$small" --pattern "*_nor_*"
  $G resize "$T/2.glb" "$T/3.glb" --width "$small" --height "$small" --pattern "*_arm_*"
  $G optimize "$T/3.glb" "$T/4.glb" --compress meshopt --texture-compress false --simplify false --palette false
  if [ "$n" = haute ]; then $G etc1s "$T/4.glb" "$OUT/boulangerie.glb" --quality 128
  else cp "$T/4.glb" "$OUT/boulangerie-basse.glb"; fi
done
rm -rf "$T"
ls -la "$OUT"/boulangerie*.glb
