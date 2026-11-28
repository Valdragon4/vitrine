# Le quartier — prototype de page d'accueil en scrollytelling

Route : `/quartier` (non indexée, hors sitemap). Code : `src/components/quartier/`.

## L'idée

Une ville miniature en 3D, fixe derrière le texte. Le défilement promène la
caméra de rue en rue : la rue du Four (boulangerie, Ordely), virage dans
l'avenue des Sports (maison sport-santé, Le Coucou), virage dans la rue des
Associations (Messagerie SMS), plongée sous la place du Marché jusqu'à la salle
des machines, remontée vers le chantier (« votre projet »).

Deux lectures du même endroit : « Le quartier » (ce que vit le client) et
« Rayons X » (murs et sol transparents, câbles, textes techniques).

## Organisation

| Fichier | Rôle |
|---|---|
| `story.ts` | Texte des chapitres, en version client et technique ; étiquettes des bâtiments |
| `Quartier.tsx` | Composant React : texte, barre, étiquettes ; charge le moteur à la demande |
| `engine/index.ts` | Rendu, ciel, lumière, post-traitement, boucle, lecture du défilement |
| `engine/path.ts` | Trajet de la caméra (points de vue, points visés, arrêts par chapitre) |
| `engine/city.ts` | Rues, immeubles, bâtiments clés, place, chantier, sous-sol, ville lointaine |
| `engine/life.ts` | Voitures, bus, passants, oiseaux, fumée, nuages |
| `engine/textures.ts` | Textures procédurales (enduit, brique, tuiles, ardoise, enrobé…) |
| `engine/build.ts` | Géométries aux UV en mètres ; fusion des volumes statiques par matériau |

Une unité vaut un mètre. Les textures procédurales déclarent la taille réelle de
leur motif : on pourra les remplacer une à une par des textures photographiques
ou générées sans toucher à la ville.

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

## Reste à faire

- Remplacer les volumes procéduraux par des modèles (glTF) ou des textures
  générées, bâtiment par bâtiment.
- Mesurer la fluidité sur un téléphone d'entrée de gamme.
- Mouvement réduit : la ville cesse de s'animer, mais la caméra suit toujours le
  défilement ; prévoir une version statique.
- Une fois validée, remplacer l'accueil (`src/app/page.tsx`) et ajouter la page
  au sitemap.
