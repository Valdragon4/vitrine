# Le quartier — prototype de page d'accueil en scrollytelling

Route : `/quartier` (non indexée, hors sitemap). Code : `src/components/quartier/`.

## L'idée

On suit **Lucie**, une habitante inventée, qui rentre chez elle à pied. Elle
croise quatre logiciels sans savoir qui les a faits : « Lucie ne me connaît
pas. » Une ville en 3D, fixe derrière le texte ; le défilement fait marcher
Lucie, et la caméra la suit jusque dans les bâtiments.

| Chapitre | Lieu | Ce que vit Lucie | Lumière |
|---|---|---|---|
| 0, 1 | au-dessus du quartier | elle rentre à pied | fin d'après-midi |
| 2 | rue du Four, boulangerie | elle commande par SMS ; sa commande est sur la tablette (Ordely) | soleil rasant |
| 3 | avenue des Sports | son téléphone reçoit un coucou, d'autres font l'exercice (Le Coucou) | soleil bas |
| 4 | salle des fêtes | elle a trouvé sa séance (Ecran Vagabond) ; « Chut, ça commence » | crépuscule |
| 5 | maison des associations | une bénévole prévient tout le club (Messagerie SMS) | nuit |
| 6 | sous la place du Marché | « Et là-dessous, il y a moi » ; puis Lucie est rentrée | nuit |
| 7 | le chantier | « Il reste une place dans le quartier. Et si c'était la vôtre ? » | ville allumée |

Ce n'est pas une journée heure par heure : aucune heure n'est affichée dans le
récit, seule la lumière avance. « Rayons X » montre ce que Lucie ne voit pas.

### Règles d'écriture

- Une phrase courte par temps (`BEATS` dans `story.ts`), qui dit ce qu'on
  regarde. Entre deux temps, l'image reste seule.
- Chaque logiciel porte son état réel : en service, en déploiement, en
  préparation. Lucie est inventée, et la dernière page le dit.
- Le texte est posé sur l'image, sans encadré ; un voile n'assombrit que son
  côté. Le lieu s'affiche sur une plaque émaillée, avec un plan où l'on voit
  Lucie ; le plan s'efface pendant les gros plans.

## Organisation

| Fichier | Rôle |
|---|---|
| `story.ts` | Récit en temps, versions Lucie et rayons X ; hauteur des chapitres ; étiquettes et plan |
| `Quartier.tsx` | Composant React : texte, barre, étiquettes, hauteur de chaque chapitre ; charge le moteur à la demande |
| `engine/index.ts` | Rendu, ciel, lumière, post-traitement, boucle, défilement amorti, qualité adaptative |
| `engine/light.ts` | Lumière du parcours : soleil, ciel, brume, étoiles, éclairage public, par position de lecture |
| `engine/lucie.ts` | Chemin de Lucie, par position de lecture |
| `engine/layout.ts` | Emplacement des quatre bâtiments visités (lu par la ville et par le trajet) |
| `engine/keys.ts` | Les bâtiments visités : silhouettes, portes, intérieurs, personnages, écrans |
| `engine/screens.ts` | Écrans animés dessinés sur canevas (tablette Ordely, notification, SMS, film) |
| `engine/path.ts` | Trajet de la caméra (images clés en chapitres), déclencheurs des scènes, pièces |
| `engine/city.ts` | Rues, immeubles, place, chantier, sous-sol, ville alentour |
| `engine/life.ts` | Voitures, passants, oiseaux, fumée, nuages |
| `engine/textures.ts` | Textures procédurales (enduit, brique, tuiles, ardoise, enrobé…) |
| `engine/build.ts` | Géométries aux UV en mètres ; fusion des volumes statiques par matériau |
| `engine/people.ts` | Personnages MakeHuman : clonage, os orientés par direction, prise en main |
| `engine/warmup.ts` | Compilation des shaders en arrière-plan avant tout affichage ou changement |
| `engine/shaders.ts` | Retouches de shader communes (grain des matières teintées) |

La télé du hall affiche `public/quartier/ecran-vagabond-site.jpg`, capture de
la page d'accueil de la préproduction (1280 × 2160 réduits à 1024 × 1728) ; la
refaire quand le site change.

Une unité vaut un mètre. Les textures procédurales déclarent la taille réelle de
leur motif : on pourra les remplacer une à une par des textures photographiques
ou générées sans toucher à la ville.

## Caméra et scènes

- Le défilement donne une position de lecture en chapitres (2,5 = la moitié du
  chapitre 2), amortie dans le temps : la caméra glisse le long de son trajet
  au lieu de suivre les à-coups de la molette. Elle reste toujours sur le
  trajet (c'est la lecture qui est amortie, pas la position), et ne coupe donc
  jamais à travers un mur dans les pièces.
- Chaque image clé de `path.ts` a son instant (`at`), un arrêt éventuel
  (`hold`), un champ (`fov`, plus large dans les pièces) et un décalage
  (`focus`) qui place l'objet regardé à côté du texte, pas dessous.
- Les gros plans sont calculés depuis la position réelle des écrans
  (`keys.focus`). Déplacer un objet dans `keys.ts` déplace la caméra avec lui.
- Chaque scène a un chronomètre (`TRIGGERS`) qui démarre quand on arrive et
  revient à zéro si l'on remonte : la commande, la notification, le SMS
  rejouent à chaque passage.
- Une seule lampe d'intérieur suit la pièce où l'on entre (le nombre de
  lumières reste fixe : aucun matériau n'est recompilé en chemin). Dans la
  salle de cinéma, le jour s'éteint et seul le film éclaire.

## Circulation

Les voitures font le tour du quartier, une voie par sens, à droite. Les deux
voies ne se croisent jamais ; chaque voiture règle sa vitesse sur la distance
qui la sépare de celle qui la précède, le long de la route, et ralentit dans
les virages. Aucune collision ni aucun blocage n'est possible par construction
(simulé sur dix minutes : aucun contact). Les traverses ont des voitures
garées.

Essayé puis écarté : des boucles par les traverses avec réservation des
carrefours (insertions mal détectées, interblocages), et le bus, trop long
pour tenir entre deux carrefours rapprochés et qui balayait l'autre voie dans
les virages.

L'essieu arrière de chaque voiture suit la voie (`route.ts`) ; la caisse est dans
son axe, l'avant et le braquage s'en déduisent : aucune roue ne dérape. La courbure
des virages monte et redescend progressivement, la voiture ralentit avant et penche
un peu. Les trottoirs sont arrondis aux angles des îlots (`KERB_RADIUS`). Un angle se
réserve (`cornerStop`, `life.ts`) : deux voitures ne s'y croisent pas, et on n'y entre
que si l'on peut en ressortir. Changer un rayon ou une voie oblige à revérifier :
trottoir mordu, voitures qui se touchent, files bloquées (simuler dix minutes).

Les voitures s'arrêtent devant Lucie, devant la caméra et entre les deux. Les phares
s'allument avec le soir.

## Rendu

- **Le soir tombe** (`light.ts`). La bascule du soleil à la lune se fait dans la
  salle obscure (s = 4,56) : on ne la voit jamais. Une seule lumière
  directionnelle sert aux deux, et les deux lampes de la salle des machines
  servent de lampadaires ailleurs : le nombre de lumières ne change pas, aucun
  shader n'est recompilé. Flaques et halos des lampadaires sont des panneaux
  additifs.
- Ciel : trois photos Poly Haven (jour, couchant, nuit), chacune avec sa carte
  d'ambiance et de reflets. On change de carte quand la caméra est à l'intérieur
  (s = 3,62 et 4,56). Le soleil est écrêté dans l'ambiance : c'est la lumière
  directionnelle qui porte les ombres.
- Immeubles (`houses.ts`, `kit.ts`) : fenêtres en retrait, moulures, volets,
  garde-corps, corniches, gouttières, lucarnes et vitrines sont modélisés, puis
  instanciés. Derrière les vitres, `shaders.ts` dessine de fausses pièces ; il pose
  aussi les salissures et casse la répétition des matières.
- Au-delà (`far.ts`) : la ville porte des photos de ces mêmes façades.
- L'occlusion ambiante ignore les feuillages découpés : sa passe de normales ne
  connaît pas l'alpha et chaque arbre y comptait pour un rectangle.
- Vitrines (`goods.ts`) : un étalage modélisé par métier, tiré de l'enseigne, dans une
  niche de 75 cm derrière une vraie vitre ; au-delà, `room` meuble la boutique (rayons,
  comptoir, sol et murs du métier). `ORDER` (`houses.ts`) répartit les métiers sans
  doublon. `?mesures` liste les boutiques et leur place.
- Murs sans ouverture (`walls.ts`) : pignons percés de fenêtres quand rien ne les
  cache, sinon conduits, ancres, réclames peintes (inventées) ou lierre. `dress`
  (`houses.ts`) habille de même les bâtiments qu'on visite.
- Avec `?mesures`, `quartierVue = [x, y, z, versX, versY, versZ]` dans la console
  place la caméra où l'on veut ; `quartierVue = null` la rend au parcours.
- `?mesures` écrit dans la console le poids de chaque objet et l'emprise des maisons.
- Rendu tonal **Neutral** (Khronos PBR Neutral), exposition 0,9 : les couleurs
  des textures et des écrans restent celles de la source. AgX, essayé, délavait
  les écrans (le rendu tonal s'applique à toute l'image).
- Reflets mesurés : le ciel photographié est bien plus lumineux que l'ancienne
  carte peinte ; vitres, carrosseries et métaux ont un gain de reflet réduit.
- Post-traitement : occlusion ambiante (GTAO, qualité haute seulement), léger
  éclat lumineux ; SMAA en qualité basse (pas de MSAA).
- Qualité basse automatique sur écran étroit ou mémoire faible ; `?qualite=basse`
  ou `?qualite=haute` la force. Sans paramètre, la qualité s'allège seule si
  les images dépassent 25 ms pendant deux secondes.
- Voitures instanciées ; passants MakeHuman skinnés (un appel de dessin par
  personne), animés en orientant leurs os. Chaque bâtiment visité est fusionné
  par matériau. La ville alentour commence au bord du quartier, façades peintes.
- Aucun shader compilé pendant le rendu : chaque arrivée (première image,
  matières, modèles, arbres, voitures, personnages) est compilée d'avance en
  parallèle (`warmup.ts`) et ne s'affiche qu'une fois prête ; variantes
  transparentes du passage sous la place préparées sur des copies. Une seule
  carte d'ombre par image ; squelettes recalculés une fois par pose.

## Photoréalisme : la boulangerie pilote

La boulangerie est modélisée dans Blender par script (`tools/quartier/`),
avec des matériaux PBR CC0 et une occlusion cuite, puis chargée en glTF
(meshopt, KTX2) après la première image. Elle remplace l'enveloppe
procédurale ; la tablette, la boulangère et la fumée restent dans le moteur.
Sans le fichier (ou si le décodage échoue), la version procédurale reste.

| Fichier | Poids | Contenu |
|---|---|---|
| `public/quartier/boulangerie.glb` | 3,7 Mo | couleurs 1024, normales et ORM 512, KTX2 ETC1S |
| `public/quartier/boulangerie-basse.glb` | 2,0 Mo | moitié de la résolution, JPEG |
| `public/quartier/ciel/` | 0,8 Mo | trois ciels et leurs ambiances |

Fabrique, outils et commandes : `tools/quartier/README.md`. Provenance :
`public/quartier/CREDITS.md`.

## Écrans : les vrais logiciels

Les écrans montrent les vraies applications, jamais des interfaces
réinventées, avec des données fictives :

- tablette de la boulangerie : page Commandes d'**Ordely** (dev, « Boulangerie
  Martin ») ; la commande de Lucie, arrivée par SMS, s'ajoute à la liste ;
- téléphone de l'association : **Akhilleus SMS** (écrire le rappel au groupe
  Assemblée générale, puis le suivi de l'envoi, en cours puis terminé) ;
- téléphones du Coucou : la notification d'**Akoucou** telle qu'Android
  l'affiche, avec le titre, le texte et l'icône du vrai planificateur ;
- télé du hall : capture du site de l'**Ecran Vagabond**.

Les captures sont dans `public/quartier/ecrans/`. Les scripts qui les
produisent (connexions, garde-fous, données fictives injectées dans le
navigateur) restent hors de ce dépôt public, sur valdragon2
(`~/quartier-captures/`).

## Reste à faire

- Personnages : visages immobiles ; la boulangère n'a pas de tenue de travail,
  seulement sa toque.
- Poids : la boulangerie pèse 3,7 Mo, l'objectif était 1 Mo par bâtiment
  (géométrie encore lourde : UV métriques non quantifiables, pains nombreux).
- Mesurer la fluidité sur un téléphone d'entrée de gamme.
- Mouvement réduit : la ville cesse de s'animer et les scènes montrent leur
  état final, mais la caméra suit toujours le défilement ; prévoir une version
  statique.
- Faire valider par l'Ecran Vagabond son apparition (nom, capture du site,
  texte technique, qui parle d'un serveur à son nom encore à venir).
- Une fois validée, remplacer l'accueil (`src/app/page.tsx`) et ajouter la page
  au sitemap.
