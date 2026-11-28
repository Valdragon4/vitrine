import * as THREE from 'three';

/**
 * Écrans des appareils qu'on approche : tablette Ordely, téléphones, film
 * projeté. Chacun est un canevas redessiné seulement quand son chapitre est
 * proche (voir `index.ts`), au plus 24 fois par seconde.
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
  const material = new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color(0.86, 0.86, 0.86), toneMapped: false });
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

// ---------------------------------------------------------------- Ordely, tablette de la boulangerie
/** Liste des commandes de l'heure ; une commande arrivée par SMS s'y glisse en tête. */
export function ordelyTablet(): Screen {
  const W = 1024, H = 680;
  const ink = '#1f1a17', ink2 = '#4a423c', ink3 = '#7a6f66', rule = '#d8d1c8', orange = '#c2410c', chalk = '#f3efe6';
  const rows = [
    { who: 'Mme Garnier', what: '1 tradition, 2 croissants', at: '12:00' },
    { who: 'Karim B.', what: '1 campagne tranchée', at: '12:10' },
    { who: 'M. Rolland', what: '2 baguettes, 1 flan', at: '12:20' },
  ];
  const fresh = { who: 'Lucie M.', what: '2 traditions, 4 pains au chocolat', at: '12:15', sms: '« Bonjour, 2 tradis et 4 pains au choc pour 12h15 svp »' };
  return makeScreen(W, H, (g, t) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    // barre
    g.fillStyle = chalk; g.fillRect(0, 0, W, 92);
    text(g, 'Ordely', 40, 60, 40, orange, 800);
    text(g, 'Commandes · retrait de 12 h', 214, 58, 28, ink2, 600);
    const n = t > 0.6 ? 4 : 3;
    rr(g, W - 210, 26, 170, 44, 22, ink);
    text(g, `${n} à préparer`, W - 125, 56, 24, '#ffffff', 700, 'center');
    // la nouvelle commande descend, les autres glissent dessous
    const k = ease((t - 0.6) / 0.7);
    const rowH = 128, top = 120;
    rows.forEach((r, i) => {
      const y = top + (i + k) * rowH;
      if (y > H) return;
      g.fillStyle = rule; g.fillRect(40, y + rowH - 8, W - 80, 2);
      text(g, r.at, 40, y + 52, 34, ink, 800);
      text(g, r.who, 170, y + 46, 30, ink, 700);
      text(g, r.what, 170, y + 88, 26, ink3, 400);
      rr(g, W - 230, y + 26, 190, 50, 25, '#ffffff', rule);
      text(g, 'Préparer', W - 135, y + 60, 24, ink2, 600, 'center');
    });
    if (t > 0.6) {
      const y = top + (k - 1) * rowH;
      g.save(); g.globalAlpha = k;
      rr(g, 24, y + 4, W - 48, rowH - 14, 18, '#fff4ec', orange);
      text(g, fresh.at, 40, y + 52, 34, orange, 800);
      text(g, fresh.who, 170, y + 46, 30, ink, 700);
      text(g, fresh.what, 170, y + 88, 26, ink2, 400);
      rr(g, W - 230, y + 26, 190, 50, 25, orange);
      text(g, 'Nouvelle', W - 135, y + 60, 24, '#ffffff', 700, 'center');
      g.restore();
    }
    // le SMS qui vient d'arriver, en bandeau
    const b = ease(t / 0.45) * (1 - ease((t - 3.2) / 0.5));
    if (b > 0.01) {
      const y = H - 150 * b;
      rr(g, 40, y, W - 80, 118, 18, ink);
      text(g, 'SMS reçu · 06 •• •• •• 42', 70, y + 42, 22, '#cfd6cf', 600);
      text(g, fresh.sms, 70, y + 86, 25, '#ffffff', 500);
    }
  });
}

// ---------------------------------------------------------------- Le Coucou, notification sur l'écran verrouillé
export function coucouPhone(): Screen {
  const W = 360, H = 740;
  return makeScreen(W, H, (g, t, time) => {
    const on = t > 0.05;
    // écran éteint, puis allumé par la notification
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, on ? '#24414a' : '#05070a'); grad.addColorStop(1, on ? '#0e1a1f' : '#020304');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    if (!on) return;
    text(g, '17:42', W / 2, 92, 54, '#f1f5f4', 300, 'center');
    text(g, 'jeudi 28 novembre', W / 2, 124, 18, '#c9d6d3', 500, 'center');
    // la notification occupe le cœur de l'écran : c'est elle qu'on vient lire
    const k = ease((t - 0.15) / 0.4);
    const y = 160 + (1 - k) * -50;
    g.save(); g.globalAlpha = k;
    rr(g, 12, y, W - 24, 400, 30, 'rgba(244,249,247,0.97)');
    rr(g, 30, y + 24, 56, 56, 14, '#2f5d50');
    text(g, 'C', 58, y + 64, 32, '#ffffff', 800, 'center');
    text(g, 'Le Coucou', 100, y + 50, 26, '#1d2b28', 800);
    text(g, 'maintenant', 100, y + 76, 18, '#5d6d69', 500);
    text(g, 'Coucou !', 30, y + 140, 40, '#1d2b28', 800);
    wrap(g, '30 secondes pour vous : montées de genoux sur place, à votre rythme.', 30, y + 186, W - 60, 34, 26, '#22322e', 500);
    rr(g, 30, y + 318, W - 60, 58, 29, '#2f5d50');
    text(g, 'Lancer l’exercice', W / 2, y + 356, 24, '#ffffff', 700, 'center');
    g.restore();
    // pulsation discrète du bas d'écran
    const p = 0.5 + 0.5 * Math.sin(time * 3);
    rr(g, W / 2 - 60, H - 26, 120, 7, 4, `rgba(255,255,255,${0.35 + p * 0.25})`);
  });
}

// ---------------------------------------------------------------- Messagerie SMS, téléphone émetteur de l'association
export function smsPhone(): Screen {
  const W = 360, H = 740;
  const msg = 'Rappel : assemblée générale jeudi à 18 h 30, salle du 1er étage. Répondez OUI pour confirmer votre venue.';
  return makeScreen(W, H, (g, t) => {
    g.fillStyle = '#f6f7f9'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, 96);
    g.fillStyle = '#e3e6ea'; g.fillRect(0, 95, W, 1);
    rr(g, 18, 30, 42, 42, 21, '#3e5a6e');
    text(g, 'AG', 39, 58, 17, '#ffffff', 700, 'center');
    text(g, 'Adhérents · groupe AG', 72, 50, 19, '#1b1f24', 700);
    const sent = Math.min(42, Math.floor(clamp((t - 0.7) / 3.2) * 42));
    text(g, t > 0.7 ? `Envoi ${sent} / 42` : '42 destinataires', 72, 76, 16, '#5b6470', 500);
    // message sortant
    const k = ease((t - 0.25) / 0.5);
    if (k > 0) {
      g.save(); g.globalAlpha = k;
      g.font = `400 19px ${SANS}`;
      const bw = W - 84, x = W - 18 - bw, y = 150 + (1 - k) * 40;
      rr(g, x, y, bw, 150, 20, '#1f6feb');
      wrap(g, msg, x + 16, y + 34, bw - 32, 25, 19, '#ffffff');
      text(g, t > 0.7 ? (sent >= 42 ? 'Envoyé à 42 personnes ✓✓' : 'Envoi en cours…') : 'Programmé', W - 22, y + 176, 15, '#5b6470', 500, 'right');
      g.restore();
    }
    // les réponses reviennent au même endroit
    const replies = [{ at: 2.6, who: 'Monique', s: 'OUI, je serai là !' }, { at: 3.4, who: 'Jean-Pierre', s: 'Oui ! Je peux amener des chaises.' }];
    replies.forEach((r, i) => {
      const a = ease((t - r.at) / 0.4);
      if (a <= 0) return;
      const y = 380 + i * 104 + (1 - a) * 30;
      g.save(); g.globalAlpha = a;
      text(g, r.who, 22, y - 6, 14, '#5b6470', 600);
      rr(g, 18, y, W - 110, 64, 20, '#ffffff', '#e3e6ea');
      wrap(g, r.s, 34, y + 39, W - 140, 24, 18, '#1b1f24');
      g.restore();
    });
    // barre de saisie
    rr(g, 14, H - 70, W - 28, 52, 26, '#ffffff', '#e3e6ea');
    text(g, 'Message…', 36, H - 37, 17, '#9aa1aa', 400);
  });
}

// ---------------------------------------------------------------- petits téléphones (adhérents, téléphones du pupitre)
/** Écran simple : éteint, ou une notification compacte. `kind` change le libellé. */
export function miniPhone(kind: 'coucou' | 'sms'): Screen {
  const W = 120, H = 240;
  return makeScreen(W, H, (g, t) => {
    g.fillStyle = t > 0 ? (kind === 'coucou' ? '#1d3a35' : '#eef1f4') : '#040506'; g.fillRect(0, 0, W, H);
    if (t <= 0) return;
    rr(g, 8, 70, W - 16, 64, 12, kind === 'coucou' ? '#e9f3ef' : '#1f6feb');
    text(g, kind === 'coucou' ? 'Coucou !' : 'Envoi…', W / 2, 110, 18, kind === 'coucou' ? '#1d2b28' : '#ffffff', 700, 'center');
  });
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
