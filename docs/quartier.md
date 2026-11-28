# Le quartier — prototype de page d'accueil en scrollytelling

Route : `/quartier` (non indexée, hors sitemap). Code : `src/components/quartier/`.

## L'idée

Une ville miniature en 3D, fixe derrière le texte. Le défilement promène la
caméra de rue en rue, et elle entre dans chaque bâtiment par sa porte pour
s'approcher de l'écran où le logiciel travaille :

| Chapitre | Lieu | Ce qu'on voit de près |
|---|---|---|
| Rue du Four | boulangerie (Ordely) | la tablette du comptoir : une commande arrivée par SMS s'ajoute à la liste |
| Avenue des Sports | maison sport-santé (Le Coucou) | le téléphone d'un passant reçoit son coucou, puis les adhérents sur leurs tapis lancent l'exercice |
| Rue des Associations | salle des fêtes (Ecran Vagabond) | la télé du hall montre le vrai site, puis la séance dans la salle obscure |
| Rue des Associations | maison des associations (Messagerie SMS) | le téléphone de l'association envoie le rappel à 42 adhérents, les réponses reviennent |
| Sous la place du Marché | salle des machines | « Chez moi, ou chez vous » : hébergé par moi, ou sur le serveur du client, à son nom |
| Au bout de l'avenue | le chantier | « votre projet » |

Deux lectures du même endroit : « Le quartier » (ce que vit le client) et
« Rayons X » (murs et sol transparents, câbles, textes techniques).

## Organisation

| Fichier | Rôle |
|---|---|
| `story.ts` | Texte des chapitres, en version client et technique ; étiquettes des bâtiments |
| `Quartier.tsx` | Composant React : texte, barre, étiquettes, hauteur de chaque chapitre ; charge le moteur à la demande |
| `engine/index.ts` | Rendu, ciel, lumière, post-traitement, boucle, défilement amorti, qualité adaptative |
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
| `engine/shaders.ts` | Retouches de shader communes (grain des matières teintées, découpe d'une porte) |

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

## Rendu

- Ciel photographié : HDRI Poly Haven « Autumn Field (Pure Sky) » (CC0), soleil
  écrêté par `tools/quartier/ciel.py`. Il sert de fond visible, de lumière
  d'ambiance et de reflets ; il est tourné pour que son soleil coïncide avec la
  lumière directionnelle (29° au-dessus de l'horizon), qui porte les ombres.
  Laisser le soleil dans l'ambiance éclairerait l'intérieur des bâtiments.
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
| `public/quartier/ciel.hdr` | 0,8 Mo | ciel HDR 1k |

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

- Étendre le photoréalisme aux autres bâtiments visités (sport-santé, salle
  des fêtes, maison des associations), puis aux immeubles courants (module de
  fenêtre glTF, textures PBR partagées).
- Personnages : animations encore simples (pas de marche à genoux souples ni
  de visage animé) ; la boulangère n'a pas de tenue de travail (le pack n'en a
  pas), seulement sa toque.
- Salle des fêtes : réexporter le modèle avec le correctif de
  `salle_des_fetes.py` (doublure de la façade percée à la porte) ; la découpe
  du moteur deviendra alors inutile.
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
