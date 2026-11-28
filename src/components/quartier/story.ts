/**
 * Texte du quartier, chapitre par chapitre. Chaque chapitre existe en deux
 * versions : ce que vit le client (`client`) et ce qui tourne derrière
 * (`tech`), affichée en vue rayons X. Les chiffres sont ceux du site
 * (`projectsData.ts`) ; les mettre à jour aux deux endroits.
 */

export interface Face {
  kicker: string;
  title: string;
  text: string;
  facts?: string[];
  cta?: { label: string; href: string; main?: boolean }[];
}

export interface Chapter {
  where: string;
  side: 'left' | 'right';
  client: Face;
  tech: Face;
}

export const CHAPTERS: Chapter[] = [
  {
    where: "Vue d'ensemble",
    side: 'left',
    client: { kicker: '', title: 'Les logiciels du quartier.', text: "Je conçois, j'héberge et je fais tourner des logiciels pour des commerces et des associations. Ils sont en service, juste là." },
    tech: { kicker: '', title: 'Les logiciels du quartier.', text: "Je conçois, j'héberge et je fais tourner des logiciels pour des commerces et des associations. Ils sont en service, juste là." },
  },
  {
    where: "Vue d'ensemble",
    side: 'left',
    client: { kicker: "Vu d'en haut", title: 'Quatre voisins, quatre logiciels.', text: "Une boulangerie, une maison sport-santé, un cinéma itinérant, des associations. Chacun utilise un outil que j'ai construit pour lui. Touchez un bâtiment pour y aller directement, ou suivez la rue." },
    tech: { kicker: 'Vu aux rayons X', title: 'Quatre réalisations, hébergées où le client le veut.', text: "Sous les rues, les bâtiments sont reliés à la salle des machines enterrée sous la place, ou à leur propre serveur. Les impulsions qui circulent, ce sont les requêtes en cours.", facts: ['3 produits en service', '10 chaînes CI/CD'] },
  },
  {
    where: 'Rue du Four',
    side: 'right',
    client: { kicker: 'Rue du Four · la boulangerie', title: 'Pendant le rush, personne ne décroche.', text: "Les clients commandent par SMS depuis l'arrêt de bus, comme ils parleraient à leur boulangère. Ordely comprend, vérifie et confirme ; la commande s'affiche sur la tablette du comptoir, à son heure de retrait.", facts: ['140+ clients par SMS', '~170 commandes / semaine', '3 sur 4 reviennent'] },
    tech: { kicker: 'Ordely', title: 'Un SMS, neuf workers, une commande.', text: 'Réception, analyse, vérification du catalogue et des horaires, réponse : chaque étape a son worker et sa file. Chaque commerce a ses données, isolées des autres.', facts: ['Flask', 'Next.js', 'Redis Streams', 'MariaDB'] },
  },
  {
    where: 'Avenue des Sports',
    side: 'left',
    client: { kicker: 'Avenue des Sports · la maison sport-santé', title: 'Un exercice de trente secondes, au bon moment.', text: "Dans la rue ou sur le tapis, le téléphone sonne : comme l'oiseau d'une horloge, l'application envoie à chaque adhérent un petit exercice, au rythme qu'il a choisi. Rien à installer depuis un magasin d'applications.", facts: ['Akhilleus', '22 avis positifs sur 23'] },
    tech: { kicker: 'Le Coucou', title: 'Un planificateur par adhérent.', text: "Application installable depuis le navigateur. Les notifications passent par Google, Apple et Mozilla, chacun avec ses règles ; l'exercice est tiré au moment de l'envoi.", facts: ['PWA', 'Web Push', 'PostgreSQL'] },
  },
  {
    where: 'Salle des fêtes',
    side: 'right',
    client: { kicker: 'Rue des Associations · la salle des fêtes', title: 'Le cinéma passe au village. Le programme suit.', text: "L'Ecran Vagabond du Trièves projette des films de village en village. Sur son nouveau site, chacun trouve sa séance par film, par village ou par date, et l'association garde la main sur ce qu'elle publie.", facts: ['Cinéma itinérant', 'Par film, village ou date'] },
    tech: { kicker: 'Ecran Vagabond', title: "Un site qui appartient à l'association.", text: "WordPress et MariaDB, prévus sur un serveur au nom de l'association, avec des accès délégués qu'elle peut retirer sans dépendre de personne. Les séances viendront de son logiciel de gestion de cinéma.", facts: ['WordPress', 'MariaDB', 'Cinegestion'] },
  },
  {
    where: 'Maison des associations',
    side: 'left',
    client: { kicker: 'Rue des Associations · la maison des associations', title: 'Deux associations, une même messagerie.', text: "Plus besoin du portable personnel d'un bénévole. À l'ordinateur, Akhilleus écrit à un groupe ou à ses 1 200 adhérents, et ce sont les téléphones du club qui envoient. Au bureau d'à côté, ALHPI échange avec chacun depuis l'ordinateur ou le téléphone : les réponses reviennent au même endroit.", facts: ['Akhilleus · ~1 200 adhérents', 'ALHPI · sur son propre serveur'] },
    tech: { kicker: 'Messagerie SMS', title: "Un moteur d'envoi, deux installations.", text: "Chez Akhilleus, je l'héberge ; chez ALHPI, elle tourne sur le serveur de l'association, qui l'administre. Les envois sont répartis entre les téléphones Android de la structure, avec un débit maîtrisé pour les grosses campagnes et une reprise sur incident.", facts: ['Next.js', 'PostgreSQL', 'Android'] },
  },
  {
    where: 'Sous la place du Marché',
    side: 'left',
    client: { kicker: 'Sous la place du Marché', title: 'Chez moi, ou chez vous.', text: "J'héberge vos outils sur mes machines, surveillées jour et nuit, et je vérifie chaque semaine que je saurais tout reconstruire. Ou je les installe sur votre propre serveur, à votre nom : vos données restent chez vous, vous en restez maître, et vous pouvez me retirer l'accès quand vous le voulez.", facts: ['Hébergement géré', 'Ou sur votre serveur', 'Vos données restent à vous'] },
    tech: { kicker: 'La salle des machines', title: '5 machines, ~170 conteneurs, ~80 règles d’alerte.', text: "Cloudflare et un reverse-proxy nginx devant, des chaînes CI/CD derrière. Prometheus, Grafana et Loki surveillent ; les sauvegardes chiffrées partent hors site et sont restaurées chaque semaine. Le même déploiement s'installe sur le serveur d'un client, à son nom.", facts: ['Docker', 'nginx', 'Prometheus', 'Restauration hebdomadaire'] },
  },
  {
    where: "Au bout de l'avenue",
    side: 'left',
    client: { kicker: "Au bout de l'avenue", title: 'Il reste de la place dans le quartier.', text: 'Votre commerce, votre association : racontez-moi ce qui vous fait perdre du temps, on regarde ensemble ce qui peut changer.', cta: [{ label: 'Demander une démo', href: '/#contact', main: true }, { label: 'Parler de mon projet', href: '/#contact' }] },
    tech: { kicker: 'En chantier', title: 'Un produit à lancer, une infrastructure à reprendre ?', text: "Chaque réalisation a sa page : le problème, ce qui a coincé, ce que ça donne aujourd'hui.", cta: [{ label: 'Voir les réalisations', href: '/#projets', main: true }, { label: 'Me proposer une mission', href: '/#contact' }] },
  },
];

export const TAGS = [
  { at: 'bakery', go: 2, client: 'Boulangerie', tech: 'Ordely', sub: 'rue du Four' },
  { at: 'sport', go: 3, client: 'Maison sport-santé', tech: 'Le Coucou', sub: 'avenue des Sports' },
  { at: 'cinema', go: 4, client: 'Salle des fêtes', tech: 'Ecran Vagabond', sub: 'rue des Associations' },
  { at: 'asso', go: 5, client: 'Association', tech: 'Messagerie SMS', sub: 'rue des Associations' },
  { at: 'server', go: 6, client: 'Mes machines', tech: '5 machines', sub: 'sous la place' },
  { at: 'plot', go: 7, client: 'Parcelle libre', tech: 'Votre projet', sub: 'en chantier' },
] as const;
