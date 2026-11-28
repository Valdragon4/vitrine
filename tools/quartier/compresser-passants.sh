#!/bin/sh
# Compression des passants (voir tools/quartier/README.md, « Passants »).
#   haute : atlas 1024, KTX2 ETC1S avec alpha (cheveux) ; géométrie meshopt
#   basse : atlas 512, WebP avec alpha (le JPEG n'a pas d'alpha ; ETC1S pèse plus lourd à cette taille)
# Textures d'abord, géométrie ensuite : l'étape de texture réécrirait la géométrie sans meshopt.
# Ni fusion, ni aplatissement, ni simplification : chaque personnage garde son squelette tel quel.
# Node ≥ 20 (gltf-transform 4.5) ; `ktx` de KTX-Software dans le PATH.
#   sh tools/quartier/compresser-passants.sh /tmp/passants_src.glb /tmp/passants-basse_src.glb [public/quartier]
set -eu
HIGH=$1; LOW=$2; OUT=${3:-public/quartier}; T=$(mktemp -d)
G="npx -y @gltf-transform/cli@4.5.1"
SAFE="--compress meshopt --texture-compress false --simplify false --palette false --join false --flatten false --instance false"
$G etc1s "$HIGH" "$T/h.glb" --quality 160
$G optimize "$T/h.glb" "$OUT/passants.glb" $SAFE
$G webp "$LOW" "$T/b.glb" --quality 82
$G optimize "$T/b.glb" "$OUT/passants-basse.glb" $SAFE
rm -rf "$T"
ls -la "$OUT"/passants*.glb
