#!/bin/sh
# Bibliothèque de matériaux PBR du quartier (Poly Haven, CC0), partagée par toute la ville.
#   haute : public/quartier/pbr/<surface>_{diff,nor,arm}.ktx2  (couleur 1024, normale et ARM 512, ETC1S)
#   basse : public/quartier/pbr/basse/<surface>_{diff,nor,arm}.jpg (couleur 512, normale et ARM 256)
# Sources 1k dans ~/opt/dl/polyhaven/tex1k (voir README.md). La taille réelle du motif
# de chaque surface est dans engine/pbr.ts (SURFACES).
set -eu
SRC=${1:-$HOME/opt/dl/polyhaven/tex1k}
OUT=public/quartier/pbr
mkdir -p "$OUT/basse"
# surface  identifiant Poly Haven  ratio (1 = carré, 2 = deux fois plus large que haut)
while read surf id ratio; do
  for kind in diff nor arm; do
    in="$SRC/${id}_${kind}.jpg"
    if [ "$kind" = diff ]; then w=1024; oetf=srgb; else w=512; oetf=linear; fi
    h=$((w / ratio))
    toktx --t2 --encode etc1s --qlevel 128 --genmipmap --assign_oetf $oetf --resize ${w}x${h} "$OUT/${surf}_${kind}.ktx2" "$in"
    echo "$OUT/basse/${surf}_${kind}.jpg:$((w / 2))" >> /tmp/pbr-basse.$$
    cp "$in" "/tmp/${surf}_${kind}.jpg"
  done
done <<'LISTE'
plaster painted_plaster_wall 1
brick red_brick_03 1
stone white_sandstone_blocks_02 1
tiles clay_roof_tiles_02 1
slate roof_slates_02 1
zinc metal_plate 1
asphalt asphalt_02 1
pavement concrete_pavement 1
cobbles cobblestone_floor_04 1
grass leafy_grass 1
concrete concrete_floor_02 1
wood wood_cabinet_worn_long 2
LISTE
# version basse en JPEG (Blender sait redimensionner et enregistrer)
args=""
while IFS=: read path w; do base=$(basename "$path"); args="$args /tmp/$base:$w"; done < /tmp/pbr-basse.$$
blender -b --factory-startup -P "$(dirname "$0")/redimensionner.py" -- "$OUT/basse" $args > /dev/null
rm -f /tmp/pbr-basse.$$ /tmp/*_diff.jpg /tmp/*_nor.jpg /tmp/*_arm.jpg
du -sh "$OUT" "$OUT/basse"
