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

- Ciel physique (`Sky`), soleil rasant d'après-midi, ombres dont la boîte suit le
  regard.
- Lumière d'ambiance et reflets tirés d'une carte d'environnement **peinte**.
  La calculer depuis le shader de ciel produit des NaN sous l'horizon sur
  certains GPU, ce qui noircit toute l'image dans le tampon flottant.
- Post-traitement : occlusion ambiante (GTAO, qualité haute seulement), léger
  éclat lumineux, rendu ACES.
- Qualité basse automatique sur écran étroit ou mémoire faible ; `?qualite=basse`
  ou `?qualite=haute` la force.
- Qualité adaptative (sans paramètre) : si les images dépassent 25 ms pendant
  deux secondes, le moteur retire l'occlusion ambiante, puis baisse la
  résolution par paliers, puis l'éclat et la taille des ombres.
- Voitures et passants sont instanciés (quelques appels de dessin pour tous) ;
  chaque bâtiment visité est fusionné par matériau.
- La ville alentour commence au bord du quartier, avec des façades peintes
  (fenêtres, rez-de-chaussée).

## Reste à faire

- Remplacer les volumes procéduraux par des modèles (glTF) ou des textures
  générées, bâtiment par bâtiment.
- Mesurer la fluidité sur un téléphone d'entrée de gamme.
- Mouvement réduit : la ville cesse de s'animer et les scènes montrent leur
  état final, mais la caméra suit toujours le défilement ; prévoir une version
  statique.
- Faire valider par l'Ecran Vagabond son apparition (nom, capture du site,
  texte technique, qui parle d'un serveur à son nom encore à venir).
- Une fois validée, remplacer l'accueil (`src/app/page.tsx`) et ajouter la page
  au sitemap.
