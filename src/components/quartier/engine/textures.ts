import * as THREE from 'three';

/**
 * Textures procédurales du quartier, peintes une fois dans des canvas.
 *
 * Aucune image n'est téléchargée : la scène reste légère et le rendu est le
 * même partout. Toutes les géométries portent des UV en mètres ; chaque
 * texture déclare donc la taille réelle de son motif (`metres`) et se répète
 * d'elle-même. Le jour où des textures photographiques ou générées arrivent,
 * elles remplacent ces fonctions une par une, sans toucher à la ville.
 */

export type Rnd = () => number;

type Paint = (g: CanvasRenderingContext2D, s: number, rnd: Rnd) => void;

function canvas(size: number, paint: Paint, rnd: Rnd): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (g) paint(g, size, rnd);
  return c;
}

function toTexture(c: HTMLCanvasElement, metres: number, color: boolean, aniso: number): THREE.Texture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / metres, 1 / metres);
  t.anisotropy = aniso;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}

/** Bruit à grains : des milliers de petites taches, plus quelques nappes floues. */
function grain(g: CanvasRenderingContext2D, s: number, rnd: Rnd, light: string, dark: string, count: number, blobs = 0) {
  for (let i = 0; i < blobs; i++) {
    const r = s * (0.05 + rnd() * 0.15);
    const x = rnd() * s, y = rnd() * s;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, rnd() < 0.5 ? light : dark);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < count; i++) {
    g.fillStyle = rnd() < 0.5 ? light : dark;
    const w = 1 + rnd() * 2;
    g.fillRect(rnd() * s, rnd() * s, w, w);
  }
}

export interface Surface {
  map: THREE.Texture;
  bump?: THREE.Texture;
  rough?: THREE.Texture;
}

export interface Textures {
  plaster: Surface;
  brick: Surface;
  stone: Surface;
  tiles: Surface;
  slate: Surface;
  zinc: Surface;
  asphalt: Surface;
  pavement: Surface;
  cobbles: Surface;
  grass: Surface;
  soil: Surface;
  concrete: Surface;
  wood: Surface;
  cloud: THREE.Texture;
}

export function makeTextures(rnd: Rnd, aniso: number): Textures {
  const S = 512;
  const surf = (paint: Paint, bumpPaint: Paint | null, metres: number): Surface => {
    const map = toTexture(canvas(S, paint, rnd), metres, true, aniso);
    const bump = bumpPaint ? toTexture(canvas(S, bumpPaint, rnd), metres, false, aniso) : undefined;
    return { map, bump };
  };

  // Enduit : presque blanc, la couleur vient du matériau. Coulures en pied de mur.
  const plaster = surf(
    (g, s, r) => {
      g.fillStyle = '#f2f0eb'; g.fillRect(0, 0, s, s);
      grain(g, s, r, 'rgba(255,255,255,.18)', 'rgba(90,80,70,.05)', 9000, 16);
      const fall = g.createLinearGradient(0, s * 0.75, 0, s);
      fall.addColorStop(0, 'rgba(70,60,50,0)'); fall.addColorStop(1, 'rgba(70,60,50,.18)');
      g.fillStyle = fall; g.fillRect(0, 0, s, s);
    },
    (g, s, r) => { g.fillStyle = '#808080'; g.fillRect(0, 0, s, s); grain(g, s, r, 'rgba(255,255,255,.5)', 'rgba(0,0,0,.5)', 26000); },
    3,
  );

  // Brique : rangs décalés, joints clairs, teintes irrégulières.
  const brickPaint = (bump: boolean): Paint => (g, s, r) => {
    g.fillStyle = bump ? '#202020' : '#cfc6b8'; g.fillRect(0, 0, s, s);
    const rows = 16, cols = 8, bh = s / rows, bw = s / cols;
    for (let y = 0; y < rows; y++) for (let x = -1; x < cols; x++) {
      const off = (y % 2) * bw / 2;
      const v = r();
      g.fillStyle = bump ? `rgb(${190 + v * 50},${190 + v * 50},${190 + v * 50})` : `hsl(${10 + v * 14},${42 + v * 18}%,${34 + v * 14}%)`;
      g.fillRect(x * bw + off + 2, y * bh + 2, bw - 4, bh - 4);
    }
    if (!bump) grain(g, s, r, 'rgba(255,255,255,.12)', 'rgba(0,0,0,.15)', 8000);
  };
  const brick: Surface = {
    map: toTexture(canvas(S, brickPaint(false), rnd), 1.6, true, aniso),
    bump: toTexture(canvas(S, brickPaint(true), rnd), 1.6, false, aniso),
  };

  // Pierre de taille : soubassements, corniches, appuis de fenêtre.
  const stone = surf(
    (g, s, r) => {
      g.fillStyle = '#d8d0c2'; g.fillRect(0, 0, s, s);
      const rows = 4;
      for (let y = 0; y < rows; y++) {
        let x = -r() * 120;
        while (x < s) { const w = 90 + r() * 120; const v = r(); g.fillStyle = `hsl(38,${12 + v * 8}%,${74 + v * 10}%)`; g.fillRect(x + 2, y * s / rows + 2, w - 4, s / rows - 4); x += w; }
      }
      grain(g, s, r, 'rgba(255,255,255,.2)', 'rgba(60,50,40,.12)', 12000);
    },
    (g, s, r) => { g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, s, s); grain(g, s, r, 'rgba(255,255,255,.4)', 'rgba(0,0,0,.4)', 20000); for (let y = 0; y <= 4; y++) { g.fillStyle = '#303030'; g.fillRect(0, y * s / 4 - 2, s, 4); } },
    2.4,
  );

  // Tuiles mécaniques : rangs avec ombre portée sous chaque rang.
  const tilePaint = (bump: boolean): Paint => (g, s, r) => {
    const rows = 14, cols = 10, h = s / rows, w = s / cols;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const v = r();
      const grd = g.createLinearGradient(0, y * h, 0, (y + 1) * h);
      if (bump) { grd.addColorStop(0, '#f0f0f0'); grd.addColorStop(1, '#303030'); }
      else { grd.addColorStop(0, `hsl(${14 + v * 10},${48 + v * 12}%,${50 + v * 8}%)`); grd.addColorStop(1, `hsl(${12 + v * 8},${50}%,${30 + v * 6}%)`); }
      g.fillStyle = grd; g.fillRect(x * w + 1, y * h, w - 2, h);
    }
    if (!bump) grain(g, s, r, 'rgba(255,240,220,.12)', 'rgba(30,20,10,.18)', 9000, 30);
  };
  const tiles: Surface = { map: toTexture(canvas(S, tilePaint(false), rnd), 2.2, true, aniso), bump: toTexture(canvas(S, tilePaint(true), rnd), 2.2, false, aniso) };

  // Ardoise : écailles grises en quinconce.
  const slatePaint = (bump: boolean): Paint => (g, s, r) => {
    g.fillStyle = bump ? '#202020' : '#3c4048'; g.fillRect(0, 0, s, s);
    const rows = 18, cols = 12, h = s / rows, w = s / cols;
    for (let y = 0; y < rows; y++) for (let x = -1; x < cols; x++) {
      const v = r(), off = (y % 2) * w / 2;
      g.fillStyle = bump ? `rgb(${170 + v * 60},${170 + v * 60},${170 + v * 60})` : `hsl(220,${6 + v * 6}%,${26 + v * 12}%)`;
      g.fillRect(x * w + off + 1, y * h + 1, w - 2, h - 2);
    }
  };
  const slate: Surface = { map: toTexture(canvas(S, slatePaint(false), rnd), 2, true, aniso), bump: toTexture(canvas(S, slatePaint(true), rnd), 2, false, aniso) };

  const zinc = surf(
    (g, s, r) => { g.fillStyle = '#8d9399'; g.fillRect(0, 0, s, s); for (let x = 0; x < s; x += s / 10) { g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x, 0, 3, s); } grain(g, s, r, 'rgba(255,255,255,.1)', 'rgba(0,0,0,.12)', 6000, 20); },
    null, 3,
  );

  // Enrobé : granulats clairs, rapiéçages, traces d'usure au centre des voies.
  const asphalt: Surface = {
    map: toTexture(canvas(S, (g, s, r) => {
      g.fillStyle = '#3b3d42'; g.fillRect(0, 0, s, s);
      grain(g, s, r, 'rgba(200,200,200,.22)', 'rgba(0,0,0,.35)', 40000, 50);
      for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(20,20,22,${0.15 + r() * 0.15})`; g.fillRect(r() * s, r() * s, 40 + r() * 140, 30 + r() * 90); }
      g.strokeStyle = 'rgba(15,15,15,.35)'; g.lineWidth = 1.2;
      for (let i = 0; i < 8; i++) { g.beginPath(); let x = r() * s, y = r() * s; g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (r() - .5) * 40; y += (r() - .5) * 40; g.lineTo(x, y); } g.stroke(); }
    }, rnd), 6, true, aniso),
    rough: toTexture(canvas(S, (g, s, r) => { g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, s, s); grain(g, s, r, 'rgba(255,255,255,.4)', 'rgba(120,120,120,.4)', 20000, 30); }, rnd), 6, false, aniso),
  };

  // Trottoir : dalles carrées et joints.
  const pavement = surf(
    (g, s, r) => {
      g.fillStyle = '#8e8a83'; g.fillRect(0, 0, s, s);
      const n = 6, w = s / n;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = r(); g.fillStyle = `hsl(35,${5 + v * 4}%,${60 + v * 10}%)`; g.fillRect(x * w + 2, y * w + 2, w - 4, w - 4); }
      grain(g, s, r, 'rgba(255,255,255,.12)', 'rgba(0,0,0,.14)', 12000, 10);
    },
    (g, s, r) => { g.fillStyle = '#a0a0a0'; g.fillRect(0, 0, s, s); const n = 6, w = s / n; g.fillStyle = '#202020'; for (let i = 0; i <= n; i++) { g.fillRect(i * w - 2, 0, 4, s); g.fillRect(0, i * w - 2, s, 4); } grain(g, s, r, 'rgba(255,255,255,.3)', 'rgba(0,0,0,.3)', 10000); },
    3,
  );

  // Pavés de la place.
  const cobblePaint = (bump: boolean): Paint => (g, s, r) => {
    g.fillStyle = bump ? '#202020' : '#6f685e'; g.fillRect(0, 0, s, s);
    const n = 16, w = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = r(), off = (y % 2) * w / 2;
      g.fillStyle = bump ? `rgb(${180 + v * 60},${180 + v * 60},${180 + v * 60})` : `hsl(${30 + v * 10},${8 + v * 6}%,${48 + v * 16}%)`;
      g.beginPath(); g.roundRect(x * w + off + 2, y * w + 2, w - 4, w - 4, 5); g.fill();
    }
  };
  const cobbles: Surface = { map: toTexture(canvas(S, cobblePaint(false), rnd), 2.4, true, aniso), bump: toTexture(canvas(S, cobblePaint(true), rnd), 2.4, false, aniso) };

  const grass = surf(
    (g, s, r) => { g.fillStyle = '#56723f'; g.fillRect(0, 0, s, s); grain(g, s, r, 'rgba(160,190,90,.25)', 'rgba(30,50,20,.3)', 50000, 70); },
    null, 8,
  );
  const soil = surf((g, s, r) => { g.fillStyle = '#5b4330'; g.fillRect(0, 0, s, s); grain(g, s, r, 'rgba(160,130,90,.25)', 'rgba(20,10,5,.3)', 30000, 40); }, null, 4);
  const concrete = surf((g, s, r) => { g.fillStyle = '#9a978f'; g.fillRect(0, 0, s, s); grain(g, s, r, 'rgba(255,255,255,.15)', 'rgba(0,0,0,.15)', 20000, 30); }, null, 4);
  const wood = surf((g, s, r) => { g.fillStyle = '#7a5236'; g.fillRect(0, 0, s, s); for (let y = 0; y < s; y += 3) { g.fillStyle = `rgba(${r() < .5 ? '255,220,180' : '40,20,10'},${0.05 + r() * 0.08})`; g.fillRect(0, y, s, 2); } }, null, 1.5);

  // Nuage : une tache douce, posée sur des panneaux tournés vers la caméra.
  const cloud = new THREE.CanvasTexture(canvas(256, (g, s, r) => {
    for (let i = 0; i < 26; i++) {
      const x = s * (0.2 + r() * 0.6), y = s * (0.35 + r() * 0.3), rad = s * (0.08 + r() * 0.16);
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, 'rgba(255,255,255,.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, s, s);
    }
  }, rnd));
  cloud.colorSpace = THREE.SRGBColorSpace;

  return { plaster, brick, stone, tiles, slate, zinc, asphalt, pavement, cobbles, grass, soil, concrete, wood, cloud };
}

/** Plaque de rue émaillée (bleu émail, filet blanc), comme la charte du site. */
export function plateTexture(text: string, bg = '#13306f', w = 640, h = 160, size = 86): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = bg;
    g.beginPath(); g.roundRect(0, 0, w, h, 24); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.88)'; g.lineWidth = 6;
    g.beginPath(); g.roundRect(14, 14, w - 28, h - 28, 12); g.stroke();
    g.fillStyle = '#f6f8fb';
    const family = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'Arial Narrow';
    g.font = `600 ${size}px ${family}, "Arial Narrow", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Store rayé d'une vitrine. */
export function stripeTexture(color: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  if (g) for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f1ece2' : color; g.fillRect(i * 32, 0, 32, 64); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
