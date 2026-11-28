# Fabrique du quartier photoréaliste

Les modèles et le ciel de `/quartier` sont fabriqués ici, hors du moteur, puis
servis depuis `public/quartier/`. Le moteur les charge après la première image
et garde la version procédurale si un fichier manque (`engine/assets.ts`).

## Outils (sans droits administrateur)

| Outil | Version | Emplacement |
|---|---|---|
| Blender | 5.2.5 LTS (archive portable, somme SHA-256 vérifiée) | `~/opt/blender-5.2.5-linux-x64`, lanceur `~/bin/blender` |
| KTX-Software | 4.4.2 (SHA-1 vérifiée) | `~/opt/KTX-Software-4.4.2-Linux-x86_64`, lanceurs `~/bin/ktx`, `~/bin/toktx` |
| gltf-transform | 4.5.1, par `npx` | — |

Sources CC0 téléchargées depuis Poly Haven dans `~/opt/dl/polyhaven/` (hors
dépôt, 38 Mo ; empreintes MD5 vérifiées au téléchargement). Liste et auteurs :
`public/quartier/CREDITS.md`.

## Ciel

```bash
blender -b --factory-startup -P tools/quartier/ciel.py -- \
  --source ~/opt/dl/polyhaven/autumn_field_puresky_1k.hdr --sortie public/quartier/ciel.hdr
```

Le soleil de la HDRI est écrêté (il éclairerait l'intérieur des bâtiments, la
lumière d'ambiance ignorant les murs) ; la lumière directionnelle du moteur le
remplace, avec ses ombres. Le script affiche la position du soleil : la
reporter dans `SKY` (`engine/assets.ts`), qui oriente le ciel en conséquence.

## Boulangerie

```bash
# 1. modèle, occlusion cuite (Cycles sur le processeur, quelques minutes)
blender -b --factory-startup -P tools/quartier/boulangerie.py -- \
  --textures ~/opt/dl/polyhaven/tex --sortie /tmp/boulangerie_src.glb

# 2. compression : géométrie meshopt, textures KTX2 (ETC1S pour la couleur, UASTC pour normale et occlusion)
npx -y @gltf-transform/cli@4.5.1 optimize /tmp/boulangerie_src.glb public/quartier/boulangerie.glb \
  --compress meshopt --texture-compress ktx2 --texture-size 1024
npx -y @gltf-transform/cli@4.5.1 optimize /tmp/boulangerie_src.glb public/quartier/boulangerie-basse.glb \
  --compress meshopt --texture-compress ktx2 --texture-size 512
```

`--sans-cuisson` produit le modèle sans occlusion ni couleur des pains, en
quelques secondes, pour vérifier la géométrie.

Les cotes du script sont celles du moteur (`engine/layout.ts`, `engine/keys.ts`) :
la caméra passe par la porte et regarde la tablette posée au bout du comptoir.
Déplacer l'un sans l'autre casse le trajet.

Ce que contient le modèle : façade enduite à embrasures réelles, soubassement
et chaînages de pierre, corniche à ressauts, fenêtres à deux vantaux, volets à
pentures, garde-corps, devanture peinte, enseigne en lettres de laiton, store
rayé, porte vitrée ouverte, toit de tuiles, gouttières, souche de cheminée ;
dedans, carrelage, solives, comptoir et présentoir vitré, étagères, ardoise,
suspensions, pains. Ce qui reste dans le moteur : la tablette (son écran est
dessiné en direct), la boulangère, le point d'où part la fumée.

Occlusion : une seule image pour tout le bâtiment, dans une seconde UV
(« AO ») ; three.js l'applique à la lumière d'ambiance seulement, ce qui
assombrit l'intérieur et les embrasures sans toucher au soleil.

## Écrans des logiciels

Les écrans de la tablette (Ordely) et du téléphone de l'association
(Akhilleus SMS) sont des captures des vraies applications, avec des données
fictives (`public/quartier/ecrans/`). La notification d'Akoucou reprend le
titre, le texte et l'icône du vrai planificateur. Les scripts de capture
vivent hors de ce dépôt public, sur valdragon2 (`~/quartier-captures/`).
