import * as THREE from 'three';
import { Geo } from './kit';
import { patchShader } from './shaders';
import type { Rnd } from './textures';

/**
 * De quoi habiller un mur aveugle : ancres de tirant, réclames peintes d'autrefois, panneau
 * d'affichage, lierre. Chaque fonction reçoit la matrice du mur : x le long du mur, y vers le haut
 * depuis le sol, z vers l'extérieur, origine au milieu du pied.
 */
export const MURALS = ['pain', 'quincaillerie', 'garage', 'chapeaux'] as const;
export type Mural = (typeof MURALS)[number];

function muralAtlas(): THREE.Texture {
  const N = 2048, C = N / 2, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  if (g) {
    const fam = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif';
    const ads: [string, string, string, string[], string][] = [
      ['#e2cf9f', '#7c2f22', '#7c2f22', ['Au bon', 'PAIN', 'de campagne'], '#c89a45'], ['#27506b', '#efe3c4', '#d8a63c', ['Grande', 'QUINCAILLERIE', 'outils · peintures · clés'], '#d8a63c'],
      ['#d9b04a', '#1f2c33', '#8d2f24', ['Mécanique', 'GARAGE', 'du Centre'], '#8d2f24'], ['#e8dcc0', '#2c4a3f', '#a3402f', ['Le chic', 'CHAPEAUX', 'pour tous les temps'], '#2c4a3f'],
    ];
    ads.forEach(([bg, ink, accent, [a, b, d], frame], i) => {
      const x = (i % 2) * C, y = Math.floor(i / 2) * C, m = x + C / 2;
      g.save(); g.beginPath(); g.rect(x + 8, y + 8, C - 16, C - 16); g.clip();
      g.fillStyle = bg; g.fillRect(x, y, C, C); g.strokeStyle = frame; g.lineWidth = 22; g.strokeRect(x + 46, y + 46, C - 92, C - 92); g.lineWidth = 5; g.strokeRect(x + 74, y + 74, C - 148, C - 148);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const fit = (t: string, font: (s: number) => string, max: number, s: number) => { g.font = font(s); const w = g.measureText(t).width; g.font = font(Math.min(s, (s * max) / w)); };
      fit(a, (s) => `italic 600 ${s}px Georgia, serif`, 700, 150); g.fillStyle = accent; g.fillText(a, m, y + 250);
      fit(b, (s) => `700 ${s}px ${fam}`, 800, 330); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillText(b, m + 9, y + 529); g.fillStyle = ink; g.fillText(b, m, y + 520);
      fit(d, (s) => `italic 600 ${s}px Georgia, serif`, 740, 120); g.fillStyle = accent; g.fillText(d, m, y + 780); g.fillRect(m - 180, y + 868, 360, 8);
      g.restore();
    });
    // la peinture a passé et s'est écaillée : on retire des taches, plus nombreuses en bas et sur les bords
    let seed = 77; const r = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    // masque : un bruit à cinq échelles, seuillé. Agrandi, il donne des écailles aux bords irréguliers.
    const n = 512, mask = document.createElement('canvas'); mask.width = mask.height = n;
    const k = mask.getContext('2d')!, img = k.createImageData(n, n), sum = new Float32Array(n * n);
    for (const [cell, amp] of [[90, 0.34], [38, 0.24], [15, 0.2], [6, 0.14], [2.5, 0.1]]) {
      const m = Math.ceil(n / cell) + 2, v = Float32Array.from({ length: m * m }, r), e = (t: number) => t * t * (3 - 2 * t);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = Math.floor(x / cell), j = Math.floor(y / cell), f = e(x / cell - i), h = e(y / cell - j), q = j * m + i;
        sum[y * n + x] += amp * ((v[q] * (1 - f) + v[q + 1] * f) * (1 - h) + (v[q + m] * (1 - f) + v[q + m + 1] * f) * h);
      }
    }
    for (let i = 0; i < n * n; i++) { const low = ((Math.floor(i / n) * 2) % n) / n; img.data[i * 4 + 3] = Math.min(255, Math.max(0, (sum[i] - (0.665 - low * 0.05)) * 4200)); }
    k.putImageData(img, 0, 0);
    g.globalCompositeOperation = 'destination-out'; g.imageSmoothingQuality = 'high'; g.drawImage(mask, 0, 0, N, N);
    for (let i = 0; i < 60; i++) { let x = r() * N, y = r() * N; g.lineWidth = 1 + r() * 2; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 14; j++) { x += (r() - 0.5) * 26; y += r() * 24; g.lineTo(x, y); } g.stroke(); }
    // et des coulures claires
    g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '235,226,205' : '70,60,48'},${0.04 + r() * 0.1})`; g.fillRect(r() * N, r() * N, 2 + r() * 26, 80 + r() * 420); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Panneau d'affichage : quelques affiches de village, inventées. */
function posterTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 640; const g = c.getContext('2d');
  if (g) {
    const fam = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif';
    g.fillStyle = '#6b5a45'; g.fillRect(0, 0, 1024, 640);
    ([['#e8c84a', '#2b2b2b', 'VIDE-GRENIER', 'dimanche, place du Marché', 30, 34, 300, 420, -0.02], ['#2d5d73', '#f3ead4', 'LOTO', 'salle des fêtes, 20 h', 362, 50, 290, 400, 0.015], ['#f1ece0', '#8d2f3a', 'CHORALE', 'répétition le jeudi', 690, 30, 300, 330, 0.01], ['#3f7a52', '#f4efe0', 'RANDONNEE', 'départ 9 h, fontaine', 700, 385, 280, 220, -0.015], ['#f3efe6', '#333333', 'COURS DE YOGA', 'il reste des places', 60, 475, 260, 140, 0.02], ['#d9774a', '#fff4e2', 'BROCHE', 'du comité', 372, 470, 270, 145, -0.01]] as [string, string, string, string, number, number, number, number, number][]).forEach(([bg, ink, a, b, x, y, w, h, rot]) => {
      g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(rot); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-w / 2 + 4, -h / 2 + 5, w, h); g.fillStyle = bg; g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = ink; g.textAlign = 'center'; let s = h * 0.24; g.font = `700 ${s}px ${fam}`; s = Math.min(s, (s * w * 0.86) / g.measureText(a).width); g.font = `700 ${s}px ${fam}`; g.fillText(a, 0, -h * 0.12);
      g.font = `500 ${Math.min(24, h * 0.13)}px ${fam}`; g.fillText(b, 0, h * 0.12); g.globalAlpha = 0.5; g.fillRect(-w * 0.3, h * 0.24, w * 0.6, 5); g.restore();
    });
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function makeWalls(iron: THREE.Material, into: (m: THREE.Material) => Geo, opts: { high: boolean; fadable: (m: THREE.Material) => void }) {
  const muralM = new THREE.MeshStandardMaterial({ map: muralAtlas(), alphaTest: 0.5, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2 });
  patchShader(muralM, { weather: { value: new THREE.Vector4(0.8, 0.5, 0.8, 0) } });
  const posterM = new THREE.MeshStandardMaterial({ map: posterTexture(), roughness: 0.8 });
  const ivyM = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, side: THREE.DoubleSide });
  const woodM = new THREE.MeshStandardMaterial({ color: '#5d4531', roughness: 0.7 }), steelM = new THREE.MeshStandardMaterial({ color: '#77807f', roughness: 0.5, metalness: 0.35 });
  [muralM, posterM, ivyM, woodM, steelM].forEach(opts.fadable);

  /** Ancres en croix : elles tiennent les poutres des planchers. */
  const tie = (M: THREE.Matrix4, x: number, y: number) => {
    for (const a of [0.7, -0.7]) into(iron).add(new Geo().box(-0.022, 0.022, -0.34, 0.34, 0, 0.03, 'b').move(new THREE.Matrix4().makeRotationZ(a)).move(new THREE.Matrix4().makeTranslation(x, y, 0.003)).move(M));
    into(iron).add(new Geo().box(-0.05, 0.05, -0.05, 0.05, 0, 0.055, 'b').move(new THREE.Matrix4().makeTranslation(x, y, 0)).move(M));
  };
  const mural = (M: THREE.Matrix4, k: Mural, x: number, y0: number, size: number) => {
    const i = MURALS.indexOf(k), u = (i % 2) / 2, v = 1 - (Math.floor(i / 2) + 1) / 2, h = size / 2;
    into(muralM).add(new Geo().quad([x - h, y0, 0.006], [x + h, y0, 0.006], [x + h, y0 + size, 0.006], [x - h, y0 + size, 0.006], [[u, v], [u + 0.5, v], [u + 0.5, v + 0.5], [u, v + 0.5]]).move(M));
  };
  const posters = (M: THREE.Matrix4, x: number, y: number, w = 2.1) => {
    const h = w * 0.625, g = new Geo(), e = 0.07;
    g.box(x - w / 2 - e, x + w / 2 + e, y - e, y, 0, 0.09, 'b'); g.box(x - w / 2 - e, x + w / 2 + e, y + h, y + h + e, 0, 0.13, 'b'); g.box(x - w / 2 - e, x - w / 2, y, y + h, 0, 0.09, 'b'); g.box(x + w / 2, x + w / 2 + e, y, y + h, 0, 0.09, 'b');
    into(woodM).add(g.move(M)); into(posterM).add(new Geo().quad([x - w / 2, y, 0.04], [x + w / 2, y, 0.04], [x + w / 2, y + h, 0.04], [x - w / 2, y + h, 0.04], [[0, 0], [1, 0], [1, 1], [0, 1]]).move(M));
  };
  /** Porte de service en acier, avec sa grille et son éclairage. */
  const service = (M: THREE.Matrix4, x: number) => {
    const g = new Geo(); g.box(x - 0.55, x + 0.55, 0, 2.2, 0, 0.05, 'b'); g.box(x - 0.47, x + 0.47, 0.05, 2.12, 0.05, 0.07, 'b'); for (let k = 0; k < 7; k++) g.box(x - 0.28, x + 0.28, 0.3 + k * 0.05, 0.325 + k * 0.05, 0.07, 0.085, 'b');
    into(steelM).add(g.move(M)); into(iron).add(new Geo().box(x + 0.34, x + 0.42, 1.0, 1.06, 0.07, 0.13, 'b').box(x - 0.7, x + 0.7, 2.34, 2.4, 0, 0.5, 'b').move(M));
  };
  /** Treillis de câbles, pour les plantes grimpantes d'un bâtiment moderne. */
  const trellis = (M: THREE.Matrix4, x0: number, x1: number, y0: number, y1: number) => {
    const g = new Geo(); for (let x = x0; x <= x1 + 1e-3; x += (x1 - x0) / 4) g.tube([[x, y0, 0.09], [x, y1, 0.09]], 0.008, 4); for (let y = y0; y <= y1 + 1e-3; y += (y1 - y0) / 5) g.tube([[x0, y, 0.09], [x1, y, 0.09]], 0.008, 4);
    into(steelM).add(g.move(M));
  };

  // ------------------------------------------------ lierre : des feuilles, instanciées
  const leaves: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  const greens = ['#38562a', '#486a33', '#2c4726', '#5b7a3a', '#6b7f3c'].map((c) => new THREE.Color(c));
  /** Couvre [x0, x1] depuis `y0` jusqu'à une lisière irrégulière, au plus `h` mètres plus haut. */
  const ivy = (M: THREE.Matrix4, x0: number, x1: number, y0: number, h: number, r: Rnd, lift = 0) => {
    const w = x1 - x0, ph = r() * 9, n = Math.round(w * h * (opts.high ? 230 : 110)), size = opts.high ? 0.14 : 0.2, e = new THREE.Euler(), q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const u = r(), x = x0 + u * w, edge = Math.min(1, Math.min(u, 1 - u) * 7 + 0.45), v = r();
      const lim = h * edge * (0.72 + 0.16 * Math.sin(x * 2.1 + ph) + 0.12 * Math.sin(x * 5.3 + ph * 2)), y = v * h;
      if (y > lim * (0.86 + r() * 0.22)) continue;
      // des trouées, plus nombreuses vers la lisière
      if (Math.sin(x * 3.1 + ph) * Math.sin(y * 2.7 + ph * 1.7) > 1.02 - (y / Math.max(0.1, lim)) * 0.4) continue;
      const s = size * (0.6 + r() * 0.75) * (1 - 0.35 * (y / h)); e.set(-0.45 + (r() - 0.5) * 0.9, (r() - 0.5) * 1.1, Math.PI + (r() - 0.5) * 1.2);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y0 + y, lift + 0.03 + r() * 0.13 * (1.15 - y / h)), q.setFromEuler(e), new THREE.Vector3(s, s, s)).premultiply(M);
      leaves.push({ m, c: greens[Math.floor(r() * greens.length)].clone().multiplyScalar(0.45 + r() * 0.5) });
    }
  };
  function flush(scene: THREE.Object3D) {
    if (!leaves.length) return;
    // feuille à trois lobes, légèrement pliée le long de la nervure
    const P = [[0, -0.5, 0], [0.42, -0.2, 0.08], [0.24, 0.08, 0.05], [0, 0.55, 0], [-0.24, 0.08, 0.05], [-0.42, -0.2, 0.08]], g = new THREE.BufferGeometry(), p: number[] = [];
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]]) p.push(...P[a], ...P[b], ...P[c]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(24), 2)); g.computeVertexNormals();
    const im = new THREE.InstancedMesh(g, ivyM, leaves.length); leaves.forEach((l, i) => { im.setMatrixAt(i, l.m); im.setColorAt(i, l.c); });
    im.castShadow = opts.high; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
  }
  return { tie, mural, posters, service, trellis, ivy, flush };
}
