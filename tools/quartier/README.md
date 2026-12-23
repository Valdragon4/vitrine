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

## Ciels

`python tools/quartier/ciels.py` télécharge les trois ciels de Poly Haven et écrit
`public/quartier/ciel/{jour,couchant,nuit}.{jpg,hdr}` : l'image visible et sa carte
d'ambiance (soleil écrêté, sol coloré). Le moteur (`engine/light.ts`) passe de l'un à
l'autre quand on est à l'intérieur.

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

`SRC=<sources 1k> node tools/quartier/pbr.mjs` fabrique la bibliothèque partagée :
`public/quartier/pbr/*.ktx2` (haute) et `pbr/basse/*.jpg` (basse). Les identifiants
Poly Haven sont en tête du script ; la taille réelle de chaque motif et sa luminance
moyenne sont dans `engine/pbr.ts` (à mettre à jour quand on change une matière :
le script affiche la moyenne).

## Ville lointaine et mobilier de rue

- `facades.ts` photographie les vraies façades du moteur (`engine/kit.ts`) :
  `facades.jpg` et `facades-nuit.jpg`, à refaire si le kit change.
- `arbres_loin.py` rend les arbres scannés de la campagne (`arbres-loin.webp`).
- `rue.py` allège jardinières, terrasses, corbeilles, armoires et plaques d'égout
  scannées (`rue.glb`) ; commandes dans l'en-tête.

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
roue, sans texture (`public/quartier/voitures.glb`, 0,27 Mo, meshopt seul). La
caisse est tendue sur 73 sections, le pavillon sur des anneaux inclinés ; optiques,
calandre et jeux de portes sont projetés sur la carrosserie. `--planche x.png` rend
les quatre pour vérifier. Les cotes sont reprises dans `engine/life.ts` (`CAR_TYPES`).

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

Compression : en haute, ETC1S **d'abord**, puis `gltf-transform optimize
--compress meshopt --texture-compress false --palette false` (dans l'autre
ordre, l'étape ETC1S réécrit la géométrie sans meshopt : +50 % de poids ;
sans `--palette false`, l'étape « palette » fond les matières sans texture et
efface leurs noms) ; en basse, l'occlusion réduite à 512, puis la même étape
`optimize`.

Pièges vécus : murs de 30 cm (faces intérieures à 30 cm de l'extérieur) : ce
que le moteur pose contre un mur (écran, télé, affiches) doit être devant ;
murs latéraux entre les façades et dalles entre les murs, jamais dans le même
plan qu'une autre face (scintillement).

## Passants (MakeHuman)

Les passants et les personnages des bâtiments sont des humains MakeHuman, fabriqués
par `tools/quartier/passants.py` avec MPFB 2 (extension Blender, ou module Python
`bpy` avec `BLENDER_USER_RESOURCES`). Packs à décompresser dans
`extensions/.user/user_default/mpfb/data` : `makehuman_system_assets`, `shirts01`,
`shirts02`, `pants02`, `shoes02`, `shoes03`, `hats03`, `suits01`
(files.makehumancommunity.org). **Plusieurs vêtements sont sous CC BY** : leurs
auteurs sont cités en bas de la page et dans `CREDITS.md` ; tenir les deux à jour.

```bash
python tools/quartier/passants.py --sortie /tmp/passants_src.glb --planche /tmp/planche.png
python tools/quartier/passants.py --basse --sortie /tmp/passants-basse_src.glb
sh tools/quartier/compresser-passants.sh /tmp/passants_src.glb /tmp/passants-basse_src.glb
```

`--seuls 4,0` ne fabrique que ces numéros (essais). Onze personnages en haute
(~11 000 triangles chacun, atlas 1024, relief 512), quatre en basse. Chaque tenue est
une pile de vêtements : ce que la pièce du dessus recouvre est retiré, sinon les
tissus se traversent. Le visage a sa propre case d'atlas. Les teintes changent la
couleur, pas le tissage.

Aucune animation dans le fichier : le moteur oriente les os (`engine/people.ts`).
`walkPose` calcule la marche depuis les pieds : celui qui porte recule sous le corps
à la vitesse d'avance (il ne glisse pas), le genou s'en déduit. Le moteur choisit les
rôles par nom (`passant_<n>`, `engine/keys.ts`) ; le 4 est Lucie, jamais dans la foule.
