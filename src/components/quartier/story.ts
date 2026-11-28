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
    client: { kicker: "Vu d'en haut", title: 'Trois voisins, trois logiciels.', text: "Une boulangerie, une maison sport-santé, une association. Chacune utilise un outil que j'ai construit pour elle. Touchez un bâtiment pour y aller directement, ou suivez la rue." },
    tech: { kicker: 'Vu aux rayons X', title: 'Trois produits, une seule infrastructure.', text: 'Sous les rues, chaque bâtiment est relié à la salle des machines enterrée sous la place. Les impulsions qui circulent, ce sont les requêtes en cours.', facts: ['3 produits en service', '10 chaînes CI/CD'] },
  },
  {
    where: 'Rue du Four',
    side: 'right',
    client: { kicker: 'Rue du Four · la boulangerie', title: 'Pendant le rush, personne ne décroche.', text: "Les clients commandent par SMS depuis l'arrêt de bus, comme ils parleraient à leur boulangère. Ordely comprend, vérifie et confirme. La commande attend sur la liste de l'heure de retrait.", facts: ['140+ clients par SMS', '~170 commandes / semaine', '3 sur 4 reviennent'] },
    tech: { kicker: 'Ordely', title: 'Un SMS, neuf workers, une commande.', text: 'Réception, analyse, vérification du catalogue et des horaires, réponse : chaque étape a son worker et sa file. Chaque commerce a ses données, isolées des autres.', facts: ['Flask', 'Next.js', 'Redis Streams', 'MariaDB'] },
  },
  {
    where: 'Avenue des Sports',
    side: 'left',
    client: { kicker: 'Avenue des Sports · la maison sport-santé', title: 'Un exercice de trente secondes, au bon moment.', text: "Comme l'oiseau d'une horloge, l'application envoie à chaque adhérent un petit exercice, au rythme qu'il a choisi. Rien à installer depuis un magasin d'applications.", facts: ['Akhilleus', '22 avis positifs sur 23'] },
    tech: { kicker: 'Le Coucou', title: 'Un planificateur par adhérent.', text: "Application installable depuis le navigateur. Les notifications passent par Google, Apple et Mozilla, chacun avec ses règles ; l'exercice est tiré au moment de l'envoi.", facts: ['PWA', 'Web Push', 'PostgreSQL'] },
  },
  {
    where: 'Rue des Associations',
    side: 'right',
    client: { kicker: 'Rue des Associations', title: "Prévenir tout le monde, depuis les téléphones de l'association.", text: "Plus besoin du portable personnel d'un bénévole. On écrit à quinze personnes ou à 1 200 adhérents, et les réponses reviennent au même endroit.", facts: ['~1 200 adhérents visés'] },
    tech: { kicker: 'Messagerie SMS', title: "Un moteur d'envoi qui ne dépend pas de la page ouverte.", text: 'Les envois sont répartis entre plusieurs téléphones Android de la structure, avec un débit maîtrisé pour les grosses campagnes et une reprise sur incident.', facts: ['Next.js', 'PostgreSQL', 'Android'] },
  },
  {
    where: 'Sous la place du Marché',
    side: 'left',
    client: { kicker: 'Sous la place du Marché', title: 'Tout ça tourne ici, chez moi.', text: "Je n'ajoute pas un prestataire de plus : j'héberge vos outils sur mes propres machines, je les surveille jour et nuit, et je vérifie chaque semaine que je saurais tout reconstruire." },
    tech: { kicker: 'La salle des machines', title: '5 machines, ~170 conteneurs, ~80 règles d’alerte.', text: 'Cloudflare et un reverse-proxy nginx devant, des chaînes CI/CD derrière. Prometheus, Grafana et Loki surveillent ; les sauvegardes chiffrées partent hors site et sont restaurées chaque semaine.', facts: ['Docker', 'nginx', 'Prometheus', 'Restauration hebdomadaire'] },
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
  { at: 'asso', go: 4, client: 'Association', tech: 'Messagerie SMS', sub: 'rue des Associations' },
  { at: 'server', go: 5, client: 'Mes machines', tech: '5 machines', sub: 'sous la place' },
  { at: 'plot', go: 6, client: 'Parcelle libre', tech: 'Votre projet', sub: 'en chantier' },
] as const;
