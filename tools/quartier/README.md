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

## Matières de toute la ville

`tools/quartier/pbr.sh` fabrique, depuis les sources 1k de Poly Haven
(`~/opt/dl/polyhaven/tex1k`, MD5 vérifiées), la bibliothèque partagée :
`public/quartier/pbr/*.ktx2` (haute, 2,9 Mo) et `public/quartier/pbr/basse/*.jpg`
(basse, 1,1 Mo). Le moteur (`engine/pbr.ts`) les pose sur les matériaux déjà
en place, surface par surface, sans reconstruire la ville.

## Arbres et mobilier

```bash
blender -b --factory-startup -P tools/quartier/arbres.py -- \
  --feuilles ~/opt/dl/ambientcg --ecorce ~/opt/dl/polyhaven/tex1k --sortie /tmp/arbres_src.glb
blender -b --factory-startup -P tools/quartier/mobilier.py -- \
  --bois ~/opt/dl/polyhaven/tex1k --sortie /tmp/mobilier_src.glb
```

Feuilles : ambientCG LeafSet010 et LeafSet027 (CC0), composées en bouquets ;
écorce : Poly Haven bark_brown_02 (CC0). Compression comme pour la
boulangerie (resize, meshopt, ETC1S en haute ; JPEG en basse) vers
`public/quartier/arbres*.glb` et `mobilier*.glb`. Le moteur (`engine/props.ts`)
les instancie aux places notées par `city.ts`.

## Voitures, grue et chantier

```bash
blender -b --factory-startup -P tools/quartier/voitures.py -- --sortie /tmp/voitures_src.glb
blender -b --factory-startup -P tools/quartier/chantier.py -- \
  --textures ~/opt/dl/polyhaven/tex1k --sortie /tmp/chantier_src.glb
```

Voitures : quatre silhouettes (citadine, berline, break, utilitaire) et une
roue, sans texture (`public/quartier/voitures.glb`, 70 Ko, meshopt seul). Les
cotes sont reprises dans `engine/life.ts` (`CAR_TYPES`) : chaque voiture garde
ses distances selon sa longueur (simulé dix minutes : aucun contact).

Chantier : palissade, base vie, dalle et murs en cours, matériel, et une grue
à tour en treillis dont la tête (`grue_tete`) tourne et la charge
(`grue_charge`) se balance. Le crochet est haut : la charge passe au-dessus
des toits les plus hauts (18,4 m), que la flèche survole. Compression comme le
reste (textures 512 en haute, 256 en basse).

## Les autres bâtiments qu'on visite

```bash
blender -b --factory-startup -P tools/quartier/salle_des_fetes.py -- --sortie /tmp/salle_src.glb
blender -b --factory-startup -P tools/quartier/sport_sante.py -- --sortie /tmp/sport_src.glb
blender -b --factory-startup -P tools/quartier/maison_associations.py -- --sortie /tmp/asso_src.glb
```

Outils communs : `tools/quartier/commun.py`. Ces modèles n'embarquent **aucune
texture** : leurs matières s'appellent `surface:<nom>:<teinte>` et le moteur
leur substitue la matière photographique partagée de la ville (`engine/keys.ts`,
`adoptModel`), en gardant l'occlusion cuite. Chacun pèse 0,3 à 0,4 Mo.

Compression : `gltf-transform optimize … --palette false` (sans quoi l'étape
« palette » fond les matières sans texture et efface leurs noms), puis ETC1S
en haute ; en basse, l'occlusion en 512.

Pièges vécus : murs de 30 cm (faces intérieures à 30 cm de l'extérieur) : ce
que le moteur pose contre un mur (écran, télé, affiches) doit être devant ;
murs latéraux entre les façades et dalles entre les murs, jamais dans le même
plan qu'une autre face (scintillement).
