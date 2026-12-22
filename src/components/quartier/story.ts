/**
 * Le récit du quartier. On suit Lucie, une habitante, de la boulangerie à la
 * séance de cinéma : elle utilise quatre logiciels sans savoir qui les a faits.
 *
 * Le texte est découpé en temps (`BEATS`), chacun visible entre deux positions
 * de lecture, en chapitres (2,5 = la moitié du chapitre 2) : les mêmes que le
 * trajet de la caméra (`engine/path.ts`). Une phrase dit ce qu'on est en train
 * de regarder, pas davantage ; entre deux temps, l'image reste seule.
 *
 * Chaque temps a deux versions : ce que vit Lucie (`client`) et ce qu'elle ne
 * voit pas (`tech`), en vue rayons X. Lucie est inventée ; les chiffres sont
 * ceux du site (`projectsData.ts`), à mettre à jour aux deux endroits.
 */

export interface Face {
  title: string;
  text?: string;
  /** Preuve : l'état du logiciel et un chiffre vérifiable. */
  proof?: string;
}

export interface Beat {
  from: number;
  to: number;
  /** Chapitre dont il prend le lieu et le côté, quand il commence avant lui (sinon, celui de `from`). */
  chapter?: number;
  client: Face;
  tech: Face;
  /** SMS que Lucie est en train d'écrire. */
  sms?: string;
  /** Temps discret : une phrase, pas de titre géant (la salle obscure). */
  quiet?: boolean;
  cta?: { client: Link[]; tech: Link[] };
  note?: string;
}
interface Link { label: string; href: string; main?: boolean }

/** Chapitres : le lieu, le côté du texte (l'objet regardé se place de l'autre), la hauteur de défilement. */
export const CHAPTERS: { where: string; side: 'left' | 'right'; vh: number }[] = [
  { where: 'Le quartier', side: 'left', vh: 180 },
  { where: 'Le quartier', side: 'left', vh: 260 },
  { where: 'Rue du Four', side: 'right', vh: 400 },
  { where: 'Avenue des Sports', side: 'left', vh: 380 },
  { where: 'Salle des fêtes', side: 'right', vh: 420 },
  { where: 'Rue des Associations', side: 'left', vh: 460 },
  { where: 'Place du Marché', side: 'left', vh: 340 },
  { where: "Au bout de l'avenue", side: 'left', vh: 340 },
];

export const BEATS: Beat[] = [
  {
    from: -1, to: 0.62,
    client: { title: 'Lucie ne me connaît pas.', text: "Pourtant, d'ici ce soir, elle va croiser quatre logiciels que j'ai faits. Je suis Valentin Marot, je les conçois et je les fais tourner pour des commerces et des associations." },
    tech: { title: 'Ce que Lucie ne voit pas.', text: "Quatre logiciels, leurs serveurs, leurs sauvegardes, et quelqu'un qui surveille tout ça. Je suis Valentin Marot, et voici l'envers du quartier." },
  },
  {
    from: 0.86, to: 1.52,
    client: { title: 'Elle rentre à pied. Suivez-la.', text: "Le pain, un peu d'exercice, un film, l'association. Tout est sur son chemin. Vous pouvez aussi toucher un bâtiment pour y aller tout droit." },
    tech: { title: 'Tout passe sous la place.', text: "Chaque bâtiment est relié à la salle des machines, ou à son propre serveur quand le client le préfère. Les impulsions qui circulent sont les requêtes en cours." },
  },
  // ------------------------------------------------------------ rue du Four
  {
    from: 1.7, to: 2.06, chapter: 2,
    sms: 'bonjour, 2 baguettes tradi et 4 croissants pour demain midi et quart svp',
    client: { title: 'Elle écrit comme elle parle.' },
    tech: { title: 'Un SMS, sans ponctuation ni format.', text: "Ordely le découpe, retrouve « tradi » au catalogue et lit « midi et quart » comme 12 h 15." },
  },
  {
    from: 2.2, to: 2.62,
    client: { title: "Personne n'a décroché.", text: "Ordely a compris le message, vérifié le stock et les horaires, puis répondu. La commande de Lucie est déjà dans la liste de la boulangère." },
    tech: { title: 'Neuf workers, une commande.', text: "Réception, analyse, vérification, réponse : chaque étape a sa file. Si l'une ralentit, les autres continuent sans rien perdre.", proof: 'Flask, Redis Streams, MariaDB, Next.js' },
  },
  {
    from: 2.68, to: 2.98,
    client: { title: '170 commandes par semaine.', text: "C'est ce qu'une vraie boulangerie reçoit ainsi, de plus de 140 clients. Trois sur quatre recommandent.", proof: "Ordely, en service depuis août 2026" },
    tech: { title: 'Chaque commerce chez lui.', text: "Une seule plateforme, des données isolées par boutique, et un retour arrière prêt à chaque mise à jour.", proof: 'Ordely, en service depuis août 2026' },
  },
  // ------------------------------------------------------------ avenue des Sports
  {
    from: 3.12, to: 3.46,
    client: { title: 'Trente secondes, rien que pour elle.', text: "Comme l'oiseau d'une horloge, Le Coucou lui propose un petit exercice, au rythme qu'elle a choisi." },
    tech: { title: 'Un planificateur par personne.', text: "L'exercice est tiré au moment de l'envoi. La notification passe par Google, Apple ou Mozilla, chacun avec ses règles.", proof: 'PWA, Web Push, PostgreSQL' },
  },
  {
    from: 3.54, to: 3.84,
    client: { title: 'Des exercices enfin refaits à la maison.', text: "Les adhérents d'Akhilleus les reçoivent sans rien installer depuis un magasin d'applications.", proof: 'Le Coucou, en service. 22 avis positifs sur 23' },
    tech: { title: "Une application sans magasin.", text: "Elle s'installe depuis le navigateur. L'équipe gère elle-même les exercices et les vidéos.", proof: 'Le Coucou, en service depuis septembre 2026' },
  },
  // ------------------------------------------------------------ salle des fêtes
  {
    from: 4.0, to: 4.24,
    client: { title: 'Ce soir, il y a cinéma.', text: "L'Ecran Vagabond du Trièves projette ses films de village en village." },
    tech: { title: "Un site au nom de l'association.", text: "Sur son propre serveur, avec des accès qu'elle peut me retirer sans dépendre de personne." },
  },
  {
    from: 4.3, to: 4.5,
    client: { title: 'Elle a trouvé sa séance toute seule.', text: "Par film, par village ou par date. L'association garde la main sur ce qu'elle publie.", proof: "Nouveau site de l'Ecran Vagabond, en préparation" },
    tech: { title: 'Les séances viennent de la billetterie.', text: "Le site lira le logiciel de gestion du cinéma : personne ne saisira deux fois le programme.", proof: 'WordPress, MariaDB. En préparation' },
  },
  {
    from: 4.6, to: 4.78, quiet: true,
    client: { title: 'Chut, ça commence.' },
    tech: { title: 'Chut, ça commence.' },
  },
  // ------------------------------------------------------------ rue des Associations, de nuit
  {
    from: 4.9, to: 5.16, chapter: 5,
    client: { title: 'La nuit est tombée.', text: "Un peu plus loin, une lumière est restée allumée. Une bénévole prépare l'assemblée générale." },
    tech: { title: "Un moteur d'envoi, deux installations.", text: "La même messagerie, hébergée chez moi pour l'une, sur le serveur du client pour l'autre." },
  },
  {
    from: 5.22, to: 5.43,
    client: { title: 'Un message, tout le club prévenu.', text: "Ce sont les téléphones de l'association qui envoient, plus le portable personnel d'une bénévole.", proof: 'Messagerie SMS, en déploiement chez Akhilleus pour ~1 200 adhérents' },
    tech: { title: 'Une campagne survit à la page fermée.', text: "Le moteur d'envoi est séparé de l'interface. Il répartit entre les téléphones et reprend après un incident.", proof: 'Next.js, PostgreSQL, Android' },
  },
  {
    from: 5.47, to: 5.72,
    client: { title: 'Et chacun peut répondre.', text: "Au bureau d'à côté, une autre association suit ses conversations depuis l'ordinateur ou le téléphone. Tout reste sur son propre serveur." },
    tech: { title: 'La même conversation, deux écrans.', text: "Installée sur le serveur de l'association, qui l'administre elle-même." },
  },
  // ------------------------------------------------------------ sous la place
  {
    from: 5.92, to: 6.2, chapter: 6,
    client: { title: "Et là-dessous, il y a moi.", text: "Pendant que Lucie rentre, cinq machines veillent sur sa commande, son exercice et ses messages." },
    tech: { title: '5 machines, ~170 conteneurs.', text: "Un reverse-proxy devant, dix chaînes de déploiement derrière. Rien ne part en production à la main.", proof: 'Docker, nginx, Cloudflare, GitHub Actions' },
  },
  {
    from: 6.24, to: 6.58,
    client: { title: 'Chez moi, ou chez vous.', text: "J'héberge vos outils, je les surveille, et je vérifie chaque semaine que je saurais tout reconstruire. Ou je les installe sur votre serveur, à votre nom." },
    tech: { title: 'Des sauvegardes prouvées.', text: "Chiffrées, copiées hors site, restaurées chaque semaine et comparées à la base en service. Près de 80 règles d'alerte.", proof: 'Prometheus, Grafana, Loki' },
  },
  // ------------------------------------------------------------ la fin
  {
    from: 6.7, to: 6.94,
    client: { title: 'Lucie est rentrée.', text: "Elle ne sait toujours pas qui a fait tout ça. C'est bon signe." },
    tech: { title: 'Rien à signaler.', text: "C'est à ça qu'on reconnaît une infrastructure qui marche." },
  },
  {
    from: 6.98, to: 7.28, chapter: 7,
    client: { title: 'Il reste une place dans le quartier.' },
    tech: { title: 'Il reste une place dans le quartier.' },
  },
  {
    from: 7.36, to: 99,
    client: { title: 'Et si c’était la vôtre ?', text: "Racontez-moi ce qui vous fait perdre du temps, dans votre commerce ou votre association. On regarde ensemble ce qui peut changer." },
    tech: { title: 'Un produit à lancer, une infrastructure à reprendre ?', text: "Chaque réalisation a sa page : le problème, ce qui a coincé, ce que ça donne aujourd'hui." },
    cta: {
      client: [{ label: 'Écrire à Valentin', href: '/#contact', main: true }, { label: 'Voir les logiciels', href: '/#produits' }],
      tech: [{ label: 'Voir les réalisations', href: '/#projets', main: true }, { label: 'Proposer une mission', href: '/#contact' }],
    },
    note: 'Lucie et son quartier sont inventés. Les logiciels et les chiffres sont réels.',
  },
];

/** Bâtiments : étiquettes de la vue d'ensemble et repères du plan. `go` : position de lecture ; `x`, `z` : place sur le plan. */
export const TAGS = [
  { at: 'bakery', go: 2.0, client: 'La boulangerie', tech: 'Ordely', sub: 'rue du Four', x: -10, z: 8.4 },
  { at: 'sport', go: 3.29, client: 'La maison sport-santé', tech: 'Le Coucou', sub: 'avenue des Sports', x: 12.4, z: 8 },
  { at: 'cinema', go: 4.13, client: 'La salle des fêtes', tech: 'Ecran Vagabond', sub: 'rue des Associations', x: 9, z: -8 },
  { at: 'asso', go: 5.24, client: "L'association", tech: 'Messagerie SMS', sub: 'rue des Associations', x: -12, z: -8.4 },
  { at: 'server', go: 6.2, client: 'Mes machines', tech: '5 machines', sub: 'sous la place', x: -12, z: -25 },
  { at: 'plot', go: 7.05, client: 'La place libre', tech: 'Votre projet', sub: 'en chantier', x: 29, z: -8 },
] as const;
