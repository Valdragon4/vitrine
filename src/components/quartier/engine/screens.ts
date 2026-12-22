import * as THREE from 'three';

/**
 * Écrans des appareils qu'on approche. Ce sont les VRAIS logiciels, jamais
 * des interfaces réinventées :
 *   - tablette de la boulangerie : captures de la page Commandes d'Ordely ;
 *   - maison des associations : Akhilleus SMS en version bureau (écrire,
 *     suivi), et la messagerie d'ALHPI sur ordinateur et téléphone ;
 *   - téléphones du Coucou : la notification que pousse le planificateur
 *     d'Akoucou (titre, texte, icône du code), dans l'habillage d'Android.
 * Les captures (public/quartier/ecrans/) sont faites sur les vraies
 * applications avec des données fictives : voir tools/quartier/ecrans/.
 *
 * Chaque écran est un canevas redessiné seulement quand son chapitre est
 * proche (voir `keys.ts`), au plus 24 fois par seconde.
 *
 * `t` est le temps écoulé depuis le déclenchement de la scène (0 tant qu'on
 * n'y est pas) : en remontant la page, l'écran revient à son état d'avant.
 */

const SANS = '"Figtree", "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };

export interface Screen {
  texture: THREE.CanvasTexture;
  material: THREE.MeshBasicMaterial;
  draw(t: number, time: number): void;
}

function makeScreen(w: number, h: number, paint: (g: CanvasRenderingContext2D, t: number, time: number) => void): Screen {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  // Un écran émet sa propre lumière ; légèrement sous 1 pour que l'éclat
  // (seuil 0,93) ne le transforme pas en halo illisible.
  const material = new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color(1, 1, 1), toneMapped: false });
  const screen = { texture, material, draw(t: number, time: number) { paint(g, t, time); texture.needsUpdate = true; } };
  screen.draw(0, 0);
  return screen;
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string) {
  g.beginPath(); g.roundRect(x, y, w, h, r);
  g.fillStyle = fill; g.fill();
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
}
function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, weight = 400, align: CanvasTextAlign = 'left') {
  g.font = `${weight} ${size}px ${SANS}`;
  g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic';
  g.fillText(s, x, y);
}
function wrap(g: CanvasRenderingContext2D, s: string, x: number, y: number, maxW: number, lh: number, size: number, color: string, weight = 400) {
  g.font = `${weight} ${size}px ${SANS}`;
  g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  let line = '';
  for (const word of s.split(' ')) {
    const tryLine = line ? `${line} ${word}` : word;
    if (g.measureText(tryLine).width > maxW && line) { g.fillText(line, x, y); line = word; y += lh; } else line = tryLine;
  }
  if (line) g.fillText(line, x, y);
  return y + lh;
}

/** Charge des images ; `ready` passe à vrai quand toutes sont là (l'écran se redessine alors). */
function images(urls: string[]) {
  const st = { list: [] as HTMLImageElement[], ready: false };
  let n = 0;
  st.list = urls.map((u) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => { n++; if (n === urls.length) st.ready = true; };
    im.src = u;
    return im;
  });
  return st;
}
/** Enchaîne des captures : `stage(t)` dit laquelle montrer (fractionnaire = fondu vers la suivante). */
function captures(w: number, h: number, urls: string[], stage: (t: number) => number): Screen {
  const im = images(urls);
  let drawnReady = false;
  const screen = makeScreen(w, h, (g, t) => {
    g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, w, h);
    if (!im.ready) return;
    drawnReady = true;
    const k = Math.max(0, Math.min(urls.length - 1, stage(t)));
    const i = Math.floor(k), f = k - i;
    g.globalAlpha = 1; g.drawImage(im.list[i], 0, 0, w, h);
    if (f > 0 && i + 1 < urls.length) { g.globalAlpha = f; g.drawImage(im.list[i + 1], 0, 0, w, h); g.globalAlpha = 1; }
  });
  // premier dessin dès que les images arrivent, même si la scène n'a pas commencé
  const poll = setInterval(() => { if (im.ready && !drawnReady) { screen.draw(0, 0); clearInterval(poll); } }, 200);
  return screen;
}

// ---------------------------------------------------------------- Ordely, tablette de la boulangerie
/** Page Commandes d'Ordely : la commande de Lucie, arrivée par SMS, prend sa place dans la liste. */
export function ordelyTablet(): Screen {
  return captures(1024, 712, ['/quartier/ecrans/ordely-avant.jpg', '/quartier/ecrans/ordely-apres.jpg'], (t) => ease((t - 0.6) / 0.35));
}

// ---------------------------------------------------------------- Akoucou, la notification sur l'écran verrouillé
/**
 * Notification Web Push d'Akoucou telle qu'Android l'affiche (application
 * installée) : titre et texte du planificateur (`lib/engine.ts` : une
 * salutation, puis « Prénom, titre de l'exercice »), icône de l'application.
 */
export function coucouPhone(first = 'Lucie'): Screen {
  const W = 360, H = 740;
  const icon = images(['/quartier/ecrans/acoukou-192.png']);
  const title = 'Coucou ! 30 secondes rien que pour toi';
  const body = `${first}, Genoux en l'air, sur place`;
  return makeScreen(W, H, (g, t) => {
    const on = t > 0.05;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    if (!on) return;
    // écran verrouillé d'Android : fond sombre, horloge, date
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1b2a33'); bg.addColorStop(1, '#0b1015');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    text(g, '17:42', W / 2, 128, 76, '#e8eef0', 400, 'center');
    text(g, 'ven. 28 nov.', W / 2, 166, 18, '#c5d0d4', 500, 'center');
    const k = ease((t - 0.1) / 0.35);
    const y = 220 + (1 - k) * 30;
    g.save(); g.globalAlpha = k;
    rr(g, 14, y, W - 28, 154, 24, 'rgba(242,245,247,0.96)');
    // ligne d'en-tête : petite icône, nom de l'application, heure
    if (icon.ready) g.drawImage(icon.list[0], 30, y + 18, 22, 22);
    text(g, 'Akoucou', 60, y + 35, 15, '#3c4448', 500);
    text(g, '· maintenant', 126, y + 35, 15, '#6b7478', 400);
    // titre, texte, et la grande icône à droite, comme le fait Android
    wrap(g, title, 30, y + 74, W - 130, 24, 19, '#15191b', 600);
    wrap(g, body, 30, y + 126, W - 130, 22, 17, '#3c4448', 400);
    if (icon.ready) { g.save(); g.beginPath(); g.arc(W - 62, y + 92, 30, 0, Math.PI * 2); g.clip(); g.drawImage(icon.list[0], W - 92, y + 62, 60, 60); g.restore(); }
    g.restore();
    rr(g, W / 2 - 56, H - 22, 112, 5, 3, 'rgba(255,255,255,0.5)');
  });
}

// ---------------------------------------------------------------- la messagerie SMS, dans la maison des associations
/** Akhilleus, version bureau : écrire le rappel au groupe, puis le suivi de l'envoi (en cours, puis terminé). */
export function akhDesktop(): Screen {
  return captures(1024, 640, ['/quartier/ecrans/akh-bureau-ecrire.jpg', '/quartier/ecrans/akh-bureau-suivi-encours.jpg', '/quartier/ecrans/akh-bureau-suivi-termine.jpg'],
    (t) => ease((t - 0.9) / 0.3) + ease((t - 3.8) / 0.4));
}
/** ALHPI, sur l'ordinateur : la liste des conversations et le fil ouvert. */
export function alhpiDesktop(): Screen {
  return captures(1024, 640, ['/quartier/ecrans/alhpi-bureau.jpg'], () => 0);
}
/** ALHPI, sur le téléphone : la même conversation. */
export function alhpiPhone(): Screen {
  return captures(540, 1168, ['/quartier/ecrans/alhpi-telephone.jpg'], () => 0);
}

/** Écran éteint (téléphones du pupitre : on ne montre pas d'interface qu'on n'a pas). */
export function darkScreen(): Screen {
  return makeScreen(8, 16, (g) => { g.fillStyle = '#050607'; g.fillRect(0, 0, 8, 16); });
}

// ---------------------------------------------------------------- film projeté dans la salle des fêtes
/** Un court plan du Trièves : le mont Aiguille au soleil couchant, des nuages qui passent. */
export function projection(): Screen {
  const W = 640, H = 360;
  const screen = makeScreen(W, H, (g, t, time) => {
    const sky = g.createLinearGradient(0, 0, 0, H * 0.75);
    sky.addColorStop(0, '#f2b366'); sky.addColorStop(0.55, '#f7d9a0'); sky.addColorStop(1, '#fdeccc');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // soleil
    g.fillStyle = 'rgba(255,240,200,0.9)'; g.beginPath(); g.arc(470, 150, 34, 0, Math.PI * 2); g.fill();
    // nuages
    g.fillStyle = 'rgba(255,250,240,0.75)';
    for (let i = 0; i < 4; i++) {
      const x = ((time * 9 + i * 190) % (W + 200)) - 100, y = 50 + i * 22;
      g.beginPath(); g.ellipse(x, y, 60, 14, 0, 0, Math.PI * 2); g.ellipse(x + 40, y - 8, 40, 12, 0, 0, Math.PI * 2); g.fill();
    }
    // montagnes lointaines
    g.fillStyle = '#9aa6b8';
    g.beginPath(); g.moveTo(0, 250); g.lineTo(90, 200); g.lineTo(170, 230); g.lineTo(260, 185); g.lineTo(360, 225); g.lineTo(460, 190); g.lineTo(560, 220); g.lineTo(W, 200); g.lineTo(W, H); g.lineTo(0, H); g.fill();
    // le mont Aiguille : une table de calcaire sur un socle boisé
    g.fillStyle = '#3d5a3a';
    g.beginPath(); g.moveTo(150, 300); g.quadraticCurveTo(250, 215, 300, 205); g.lineTo(380, 205); g.quadraticCurveTo(430, 215, 520, 300); g.fill();
    g.fillStyle = '#e8dcc4';
    g.beginPath(); g.moveTo(292, 210); g.lineTo(300, 135); g.lineTo(312, 120); g.lineTo(372, 120); g.lineTo(382, 135); g.lineTo(388, 210); g.fill();
    g.fillStyle = 'rgba(160,120,90,0.35)'; g.fillRect(352, 122, 26, 88);
    // prés et village
    g.fillStyle = '#6f8f4e'; g.fillRect(0, 290, W, H - 290);
    g.fillStyle = '#5d7c41'; g.beginPath(); g.moveTo(0, 300); g.quadraticCurveTo(320, 270, W, 305); g.lineTo(W, H); g.lineTo(0, H); g.fill();
    for (let i = 0; i < 7; i++) { const x = 60 + i * 26; g.fillStyle = '#efe3cc'; g.fillRect(x, 300 - (i % 2) * 4, 18, 14); g.fillStyle = '#b5654a'; g.beginPath(); g.moveTo(x - 2, 300 - (i % 2) * 4); g.lineTo(x + 9, 292 - (i % 2) * 4); g.lineTo(x + 20, 300 - (i % 2) * 4); g.fill(); }
    // carton de titre
    const a = ease(t / 1.2) * (1 - ease((t - 4.5) / 1));
    if (a > 0.01) {
      g.fillStyle = `rgba(20,14,8,${0.55 * a})`; g.fillRect(0, 0, W, H);
      g.save(); g.globalAlpha = a;
      text(g, 'Ecran Vagabond du Trièves', W / 2, 168, 34, '#fff7e6', 800, 'center');
      text(g, 'présente', W / 2, 206, 22, '#f2dcb4', 500, 'center');
      g.restore();
    }
    // grain et vignettage de projection
    const v = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.85);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = v; g.fillRect(0, 0, W, H);
  });
  // Le film doit éclairer la salle : il passe au-dessus du seuil d'éclat.
  screen.material.color.setScalar(1.25);
  return screen;
}
