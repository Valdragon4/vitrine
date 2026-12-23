import * as THREE from 'three';
import { DOOR, doorPiece, gableEnds, Geo, gutter, pierced, PROFILES, railPiece, ridge, roofShell, shutterPiece, WIN, windowPiece } from './kit';
import { makeGoods, TRADES } from './goods';
import { patchShader } from './shaders';
import { makeWalls, type Mural } from './walls';
import type { Footprint } from './layout';
import type { Rnd } from './textures';

/**
 * Immeubles du quartier, assemblés avec les pièces de `kit.ts`.
 *
 * Les murs sont percés aux vraies baies ; menuiseries, volets, garde-corps et
 * vitres sont instanciés (une pièce, des centaines de places). Derrière chaque
 * vitre, une pièce en trompe-l'œil (shaders.ts) : rideaux, meubles, et des
 * lampes qui s'allument une à une avec le soir.
 *
 * Chaque immeuble tire ses choix de sa propre graine : en retoucher un ne
 * change pas les autres.
 */
export interface HouseMats {
  /** enduits teintés, puis brique */
  walls: THREE.Material[]; brick: THREE.Material;
  trims: THREE.Material[]; plinth: THREE.Material;
  tiles: THREE.Material; slate: THREE.Material; zinc: THREE.Material; terracotta: THREE.Material;
  iron: THREE.Material;
  /** peinture des menuiseries, blanche : la couleur vient de chaque instance */
  paint: THREE.Material;
  glass: THREE.Material;
  /** vraie vitre des devantures : on voit l'étalage au travers */
  clear: THREE.Material;
}

const SHUTTERS = ['#6f8896', '#7d8f78', '#8a4a42', '#d8d2c4', '#9aa7ab', '#48606e', '#a08a6a', '#5b6b54'];
const FRAMES = ['#ece8de', '#ece8de', '#e2dccd', '#cfd2cc', '#8a8f8c'];
const DOORS = ['#2f4a44', '#5a2a26', '#27384a', '#6b4a2e', '#3a3a38', '#7a8a86', '#8a6a3a'];
const SHOPS = ['#23404a', '#5b2a2a', '#2f5548', '#38383a', '#1d3560', '#6d5238', '#7c8b84', '#8d3b2f'];
export const SHOP_NAMES = ['Fleurs', 'Librairie', 'Café de la Place', 'Pharmacie', 'Coiffure', 'Fromagerie', 'Primeur', 'Cordonnerie'];
/** Les métiers, dans l'ordre où les boutiques se posent : aucun ne revient avant que tous soient passés. */
const ORDER = [3, 0, 2, 5, 6, 7, 1, 4];
const FONTS = ['600 88px Georgia, serif', 'italic 600 84px Georgia, serif', '600 84px "Barlow Condensed", sans-serif'];

function signs(): { map: THREE.Texture } {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
  const g = c.getContext('2d');
  if (g) {
    const fam = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif';
    SHOP_NAMES.forEach((n, i) => {
      g.font = FONTS[i % 3].replace('"Barlow Condensed"', fam); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillText(n, 515, i * 128 + 69);
      g.fillStyle = i % 2 ? '#e9d9ae' : '#f2ede2'; g.fillText(n, 512, i * 128 + 65);
    });
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return { map };
}

type Cover = [eaves: number, rise: number];

export function makeHouses(M: HouseMats, opts: { high: boolean; fabric: THREE.Material[]; fadable: (m: THREE.Material) => void; noAwning: (x: number, z: number) => boolean; night: { value: number } }) {
  const merged = new Map<THREE.Material, Geo>();
  const into = (m: THREE.Material) => { let g = merged.get(m); if (!g) { g = new Geo(); merged.set(m, g); } return g; };
  const painted = new Map<string, THREE.MeshStandardMaterial>();
  const paintOf = (c: string) => {
    let m = painted.get(c);
    if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.42 }); patchShader(m, { weather: { value: new THREE.Vector4(0.25, 0.35, 0.25, 0) } }); opts.fadable(m); painted.set(c, m); }
    return m;
  };
  const signMat = new THREE.MeshStandardMaterial({ map: signs().map, transparent: true, alphaTest: 0.25, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -1 });

  const goods = makeGoods(opts.night, opts.high); opts.fadable(goods.mat);
  /** Où sont les boutiques (contrôle : `?mesures`). */
  const shops: { trade: string; at: THREE.Vector3; out: THREE.Vector3 }[] = [];
  const walls = makeWalls(M.iron, into, opts);

  type Slot = { m: THREE.Matrix4; c?: string };
  const lists: Record<string, Slot[]> = {};
  const put = (k: string, m: THREE.Matrix4, c?: string) => { (lists[k] ??= []).push({ m, c }); };
  const T = (x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz));

  const GF = 3.35, FH = 2.95;

  /** Devanture en bois : soubassement, pilastres, vitrines, porte en retrait, bandeau à corniche, store. */
  function shop(H: THREE.Matrix4, front: number, w: number, r: Rnd, r2: Rnd, awn: boolean) {
    const color = SHOPS[Math.floor(r() * SHOPS.length)], g = new Geo(), x = w / 2, z0 = front, name = (r(), ORDER[shops.length % ORDER.length]);
    const top = 2.62, out = 0.12, sill = 0.58, dw = 0.95, left = r() < 0.5, dx = left ? -x + 0.3 + dw / 2 : x - 0.3 - dw / 2;
    // pilastres à base et chapiteau
    for (const px of [-x + 0.12, x - 0.12]) {
      g.box(px - 0.12, px + 0.12, 0, 3.02, z0 - 0.02, z0 + out, 'b'); g.box(px - 0.075, px + 0.075, 0.42, 2.5, z0 + out, z0 + out + 0.018, 'b');
      g.bar([[0, 0], [0.03, 0], [0.03, 0.22], [0, 0.26]], px - 0.12, px + 0.12, z0 + out); g.bar([[0, 0], [0.02, 0.02], [0.05, 0.08], [0.05, 0.13], [0, 0.15]], px - 0.12, px + 0.12, z0 + out, 2.56);
    }
    // bandeau et sa corniche
    g.box(-x + 0.24, x - 0.24, top, 3.02, z0 - 0.02, z0 + out - 0.02, 'blr');
    g.bar([[0, 0], [0.03, 0.01], [0.05, 0.06], [0.14, 0.1], [0.17, 0.14], [0.17, 0.19], [0, 0.23]], -x, x, z0 + out - 0.02, 3.0);
    // vitrine : allège à panneaux, montants, traverse haute
    const a = left ? dx + dw / 2 + 0.05 : -x + 0.24, b = left ? x - 0.24 : dx - dw / 2 - 0.05, zf = z0 + 0.05;
    g.box(a, b, 0, sill, z0 - 0.1, zf, 'blr'); g.box(a - 0.02, b + 0.02, sill, sill + 0.05, z0 - 0.1, zf + 0.05, 'b');
    const nP = Math.max(1, Math.round((b - a) / 0.9));
    for (let k = 0; k < nP; k++) { const p0 = a + ((b - a) * k) / nP + 0.08, p1 = a + ((b - a) * (k + 1)) / nP - 0.08; g.bar([[0, 0], [0.02, 0.02], [0.02, 0.36], [0, 0.38]], p0, p1, zf, 0.12); }
    const nM = Math.max(1, Math.round((b - a) / 1.35));
    for (let k = 0; k <= nM; k++) { const mx = a + ((b - a) * k) / nM; g.box(mx - 0.03, mx + 0.03, sill + 0.05, top, z0 - 0.05, zf, 'b'); }
    g.box(a, b, 2.16, 2.21, z0 - 0.04, zf - 0.012, 'blr'); g.box(a, b, top - 0.05, top, z0 - 0.05, zf, 'blr');
    put('clear', new THREE.Matrix4().multiplyMatrices(H, T((a + b) / 2, sill + 0.05, z0 + 0.012, 0, b - a, top - sill - 0.1, 1)));
    // derrière la vitre : une niche de 75 cm avec son étalage, ouverte sur la boutique
    const deep = 0.75, yb = sill + 0.05, zb = z0 - deep;
    g.quad([a, yb, z0], [b, yb, z0], [b, yb, zb], [a, yb, zb]); g.quad([a, yb, z0], [a, yb, zb], [a, top, zb], [a, top, z0]); g.quad([b, yb, zb], [b, yb, z0], [b, top, z0], [b, top, zb]); g.quad([a, top, zb], [b, top, zb], [b, top, z0], [a, top, z0]);
    // dos de l'étalage : soubassement, retombée du plafond et cloison côté porte, vus depuis la boutique
    g.box(a, b, 0, yb + 0.06, zb - 0.03, zb); g.box(-x + 0.14, x - 0.14, top, 3.0, z0 - 0.4, z0 - 0.33); g.box(left ? a - 0.04 : b, left ? a : b + 0.04, 0, top, zb, z0);
    goods.display(new THREE.Matrix4().multiplyMatrices(H, T(a, yb, z0 - 0.03)), TRADES[name], b - a, deep - 0.05, top - yb, r2);
    shops.push({ trade: TRADES[name], at: new THREE.Vector3(0, 1.6, z0).applyMatrix4(H), out: new THREE.Vector3(0, 0, 1).transformDirection(H) });
    goods.room(new THREE.Matrix4().multiplyMatrices(H, T(-x + 0.14, 0.03, z0 - 0.33)), TRADES[name], w - 0.28, 3.3, 2.94, r2);
    // porte vitrée, en retrait
    const zd = z0 - 0.32, e = dw / 2;
    g.quad([dx - e, 0, z0], [dx - e, 0, zd], [dx - e, top, zd], [dx - e, top, z0]); g.quad([dx + e, 0, zd], [dx + e, 0, z0], [dx + e, top, z0], [dx + e, top, zd]); g.quad([dx - e, top, zd], [dx + e, top, zd], [dx + e, top, z0], [dx - e, top, z0]);
    g.box(dx - e, dx - e + 0.09, 0.03, 2.2, zd - 0.04, zd + 0.02, 'b'); g.box(dx + e - 0.09, dx + e, 0.03, 2.2, zd - 0.04, zd + 0.02, 'b');
    g.box(dx - e + 0.09, dx + e - 0.09, 0.03, 0.7, zd - 0.04, zd + 0.02, 'blr'); g.box(dx - e, dx + e, 2.12, 2.24, zd - 0.04, zd + 0.02, 'b'); g.box(dx - e + 0.2, dx + e - 0.2, 0.16, 0.57, zd + 0.02, zd + 0.035, 'b');
    g.box(dx - e, dx + e, top - 0.05, top, zd - 0.04, zd + 0.02, 'b');
    into(M.iron).add(new Geo().box(dx + (left ? e - 0.13 : -e + 0.1), dx + (left ? e - 0.1 : -e + 0.13), 0.95, 1.35, zd + 0.045, zd + 0.07).move(H));
    put('clear', new THREE.Matrix4().multiplyMatrices(H, T(dx, 0.7, zd, 0, dw - 0.18, top - 0.75, 1)));
    into(M.plinth).add(new Geo().box(dx - e, dx + e, 0, 0.03, zd, z0 + 0.06, 'bd').move(H));
    into(paintOf(color)).add(g.move(H));
    // enseigne peinte : une bande de l'atlas
    const sw = Math.min(x - 0.35, 1.5), sh = sw / 4, v0 = 1 - (name + 1) / 8, s = new Geo();
    s.quad([-sw, 2.83 - sh, z0 + out - 0.012], [sw, 2.83 - sh, z0 + out - 0.012], [sw, 2.83 + sh, z0 + out - 0.012], [-sw, 2.83 + sh, z0 + out - 0.012], [[0, v0 - 0.0625], [1, v0 - 0.0625], [1, v0 + 0.1875], [0, v0 + 0.1875]].map(([u, v]) => [u, v]) as [number, number][]);
    // la bande ne fait que 128 px de haut : on n'en garde que le cœur
    const q = sh / 2; s.p = []; s.n = []; s.u = [];
    s.quad([-sw, 2.83 - q, z0 + out - 0.012], [sw, 2.83 - q, z0 + out - 0.012], [sw, 2.83 + q, z0 + out - 0.012], [-sw, 2.83 + q, z0 + out - 0.012], [[0, v0], [1, v0], [1, v0 + 0.125], [0, v0 + 0.125]]);
    into(signMat).add(s.move(H));
    if (awn) {
      const f = new Geo(), y1 = 2.6, y0 = 2.18, d = 0.95, n = Math.round(w / 0.3), W = x - 0.16;
      f.quad([-W, y0, z0 + out + d], [W, y0, z0 + out + d], [W, y1, z0 + out], [-W, y1, z0 + out]);
      for (let k = 0; k < n; k++) {
        const p0 = -W + (2 * W * k) / n, p1 = -W + (2 * W * (k + 1)) / n, m = (p0 + p1) / 2, zz = z0 + out + d;
        f.quad([p0, y0 - 0.15, zz], [m, y0 - 0.2, zz], [m, y0, zz], [p0, y0, zz]); f.quad([m, y0 - 0.2, zz], [p1, y0 - 0.15, zz], [p1, y0, zz], [m, y0, zz]);
      }
      into(opts.fabric[Math.floor(r() * opts.fabric.length)]).add(f.move(H));
      into(M.iron).add(new Geo().tube([[-W, y1, z0 + out], [-W, y0, z0 + out + d], [W, y0, z0 + out + d], [W, y1, z0 + out]], 0.014, 5).move(H));
    }
  }

  /** `cover` : ce que le voisin cache des pignons gauche (-x) et droit (+x), en hauteur d'égout et montée de toit ; [0, 0] : pignon libre. */
  function house(cx: number, cz: number, w: number, d: number, floors: number, theta: number, cover: [Cover, Cover]) {
    let seed2 = Math.abs(Math.floor(cx * 3571 + cz * 27011 + d * 911)) % 2147483646 + 1;
    const r2: Rnd = () => { seed2 = (seed2 * 16807) % 2147483647; return (seed2 - 1) / 2147483646; };
    for (let i = 0; i < 4; i++) r2();
    let seed = Math.abs(Math.floor(cx * 7919 + cz * 104729 + w * 1301)) % 2147483646 + 1;
    const r: Rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < 4; i++) r();
    const pick = <X,>(a: X[]) => a[Math.floor(r() * a.length)];
    const H = T(cx, 0, cz, theta), at = (m: THREE.Matrix4) => new THREE.Matrix4().multiplyMatrices(H, m);
    const top = GF + floors * FH + 0.05, front = d / 2, x = w / 2;
    const brick = r() < 0.16, wall = brick ? M.brick : pick(M.walls), trim = pick(M.trims);
    const style = (['plain', 'moulded', 'moulded', 'cornice'] as const)[Math.floor(r() * 4)];
    const frame = pick(FRAMES), shut = r() < 0.68 ? pick(SHUTTERS) : null, rails = r() < 0.45, isShop = r() < 0.5 && w > 4.6;
    const cols = Math.max(1, Math.floor((w - 0.35) / (shut ? 2.1 : 1.75))), sp = w / cols;

    // ------------------------------------------------ baies
    const holesF: [number, number, number, number][] = [], holesB: [number, number, number, number][] = [];
    const window_ = (wx: number, y: number, back: boolean, sh: boolean, rail: boolean) => {
      const m = at(back ? T(-wx, y, -front, Math.PI) : T(wx, y, front));
      put(`win_${style}`, m); put(`frame_${style}`, m, frame); put('glass', m);
      (back ? holesB : holesF).push([wx - WIN.w / 2, wx + WIN.w / 2, y, y + WIN.h]);
      if (sh && shut) {
        const o = WIN.w / 2 + 0.03, tilt = 0.05 + r() * 0.1;
        put('shutter', new THREE.Matrix4().multiplyMatrices(m, T(o, 0.01, 0, -tilt)), shut);
        put('shutterL', new THREE.Matrix4().multiplyMatrices(m, T(-o, 0.01, 0, tilt)), shut);
      }
      if (rail) put('rail', m);
    };
    for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
      const wx = -x + sp * (c + 0.5), y = GF + 0.72 + f * FH;
      window_(wx, y, false, true, rails && !(shut && f > 1));
      window_(wx, y, true, false, false);
    }
    // ------------------------------------------------ rez-de-chaussée
    if (isShop) {
      const sw = Math.min(w - 0.5, 6.2);
      holesF.push([-sw / 2 + 0.1, sw / 2 - 0.1, 0, 3.0]);
      const p = new THREE.Vector3(0, 2.6, front + 0.52).applyMatrix4(H);
      const awn = r() < 0.6;
      shop(H, front, sw, r, r2, awn && !opts.noAwning(p.x, p.z));
    } else {
      const slot = Math.floor(r() * cols), dx = -x + sp * (slot + 0.5), m = at(T(dx, 0, front));
      put('door_trim', m); put('door_leaf', m, pick(DOORS)); put('door_iron', m); put('glass', new THREE.Matrix4().multiplyMatrices(m, T(0, 2.24, -DOOR.deep + 0.055, 0, 1, 0.24, 1)));
      holesF.push([dx - DOOR.w / 2, dx + DOOR.w / 2, 0, DOOR.h]);
      for (let c = 0; c < cols; c++) if (c !== slot) window_(-x + sp * (c + 0.5), 1.02, false, true, false);
    }

    // ------------------------------------------------ murs et modénature
    const g = new Geo();
    pierced(g, -x, x, 0, top, front, holesF); pierced(g, -x, x, 0, top, front, holesB, true);
    const t = new Geo(), pl = new Geo();
    if (!isShop) {
      const dh = holesF[holesF.length - 1 - (cols - 1)];
      const door = holesF.find((q) => q[2] === 0) ?? dh;
      pl.bar(PROFILES.plinth, -x, door[0] - 0.17, front); pl.bar(PROFILES.plinth, door[1] + 0.17, x, front);
    }
    t.bar(PROFILES.band, -x, x, front, GF - 0.02); t.bar(PROFILES.band, -x, x, front, GF - 0.02);
    t.ring(r() < 0.5 ? PROFILES.cornice : PROFILES.cornice2, w - 0.02, d, top - 0.12);
    const quoins = r() < 0.4;
    if (quoins) {
      // chaînes d'angle en pierre, en besace
      for (const s of [-1, 1]) for (let k = 0, y = isShop ? GF + 0.25 : 0.6; y < top - 0.5; y += 0.36, k++) {
        const l = k % 2 ? 0.42 : 0.27; t.box(s < 0 ? -x : x - l, s < 0 ? -x + l : x, y, y + 0.335, front - 0.01, front + 0.028, 'b');
      }
    }

    // ------------------------------------------------ toit
    const kind = r(), roofMat = kind < 0.5 ? M.tiles : M.slate, mans = kind > 0.72 && floors > 1;
    const e = front + 0.3, y0 = top + 0.26, rise = mans ? 0 : Math.min(3.1, d * (roofMat === M.tiles ? 0.36 : 0.44));
    const prof: [number, number][] = mans
      ? [[e - 0.08, y0], [front - 0.55, y0 + 2.35], [0, y0 + 3.0], [-front + 0.55, y0 + 2.35], [-e + 0.08, y0]]
      : [[e, y0], [0, y0 + rise * (e / front)], [-e, y0]];
    const rg = new Geo(); roofShell(rg, prof, w, 0.02); into(roofMat).add(rg.move(H));
    gableEnds(g, prof.map(([z, y]) => [THREE.MathUtils.clamp(z, -front, front), y - 0.03] as [number, number]), w, top - 0.1);
    const peak = prof.reduce((m, q) => Math.max(m, q[1]), 0);
    const rd = new Geo(); ridge(rd, x, peak + 0.02, 0, 0.12); into(roofMat === M.tiles ? M.terracotta : M.zinc).add(rd.move(H));
    if (mans) { const br = new Geo(); for (const s of [1, -1]) br.tube([[-x, y0 + 2.36, s * (front - 0.54)], [x, y0 + 2.36, s * (front - 0.54)]], 0.06, 8); into(M.zinc).add(br.move(H)); }
    const gz = prof[0][0];
    const gt = new Geo(); gutter(gt, x + 0.02, y0 + 0.02, gz, 1); gutter(gt, x + 0.02, y0 + 0.02, -gz, -1);
    // descente d'eau : col de cygne, tuyau, colliers, dauphin en fonte
    const px = x - 0.16;
    gt.tube([[px, y0 - 0.04, gz + 0.06], [px, y0 - 0.2, gz + 0.04], [px, top - 0.42, front + 0.08], [px, top - 0.6, front + 0.08], [px, 1.1, front + 0.08]], 0.045, 8);
    for (let y = 1.6; y < top - 0.6; y += 1.9) gt.box(px - 0.06, px + 0.06, y, y + 0.03, front, front + 0.135, 'b');
    into(M.zinc).add(gt.move(H));
    into(M.iron).add(new Geo().tube([[px, 1.12, front + 0.08], [px, 0.22, front + 0.08], [px, 0.12, front + 0.18]], 0.055, 8).move(H));

    // lucarnes, alignées sur les travées
    if (mans || (roofMat === M.slate && r() < 0.75)) {
      for (let c = 0; c < cols; c++) for (const s of mans ? [1, -1] : [1]) {
        const lx = -x + sp * (c + 0.5), zf = mans ? front - 0.14 : front * 0.62, yb = mans ? y0 + 0.45 : y0 + rise * (e / front) * (1 - zf / e) - 0.05, lw = 1.12, lh = 1.45, hw = 0.74, hh = 1.12;
        const D = at(T(s > 0 ? lx : -lx, yb, 0, s > 0 ? 0 : Math.PI)), q = new Geo(), z = new Geo(), fr = new Geo(), bk = mans ? front - 1.0 : -0.1;
        pierced(q, -lw / 2, lw / 2, -0.3, lh, zf, [[-hw / 2, hw / 2, 0.16, 0.16 + hh]]);
        for (const k of [-1, 1]) q.quad(k < 0 ? [-hw / 2, 0.16, zf] : [hw / 2, 0.16, zf - 0.12], k < 0 ? [-hw / 2, 0.16, zf - 0.12] : [hw / 2, 0.16, zf], k < 0 ? [-hw / 2, 0.16 + hh, zf - 0.12] : [hw / 2, 0.16 + hh, zf], k < 0 ? [-hw / 2, 0.16 + hh, zf] : [hw / 2, 0.16 + hh, zf - 0.12]);
        q.bar([[0, 0], [0.05, 0], [0.07, 0.05], [0, 0.08]], -hw / 2 - 0.05, hw / 2 + 0.05, zf, 0.09);
        z.quad([lw / 2, -0.3, zf], [lw / 2, -0.3, bk], [lw / 2, lh, bk], [lw / 2, lh, zf]); z.quad([-lw / 2, -0.3, bk], [-lw / 2, -0.3, zf], [-lw / 2, lh, zf], [-lw / 2, lh, bk]);
        // fronton et petit toit à deux pans
        const pk = lh + 0.42, o = 0.12;
        q.tri([-lw / 2, lh, zf], [lw / 2, lh, zf], [0, pk, zf], [[0, 0], [lw, 0], [lw / 2, 0.42]]);
        z.quad([lw / 2 + o, lh - 0.05, zf + o], [lw / 2 + o, lh - 0.05, bk], [0, pk + 0.04, bk], [0, pk + 0.04, zf + o]); z.quad([-lw / 2 - o, lh - 0.05, bk], [-lw / 2 - o, lh - 0.05, zf + o], [0, pk + 0.04, zf + o], [0, pk + 0.04, bk]);
        z.quad([lw / 2 + o, lh - 0.1, zf + o], [lw / 2 + o, lh - 0.05, zf + o], [0, pk + 0.04, zf + o], [0, pk - 0.02, zf + o]); z.quad([-lw / 2 - o, lh - 0.05, zf + o], [-lw / 2 - o, lh - 0.1, zf + o], [0, pk - 0.02, zf + o], [0, pk + 0.04, zf + o]);
        const fz = zf - 0.06; fr.box(-hw / 2, -hw / 2 + 0.05, 0.16, 0.16 + hh, fz - 0.04, fz, 'b'); fr.box(hw / 2 - 0.05, hw / 2, 0.16, 0.16 + hh, fz - 0.04, fz, 'b'); fr.box(-hw / 2, hw / 2, 0.16, 0.22, fz - 0.04, fz, 'b'); fr.box(-hw / 2, hw / 2, 0.1 + hh, 0.16 + hh, fz - 0.04, fz, 'b'); fr.box(-0.035, 0.035, 0.2, 0.12 + hh, fz - 0.04, fz + 0.01, 'b'); fr.box(-hw / 2 + 0.05, hw / 2 - 0.05, 0.72, 0.745, fz - 0.04, fz, 'b');
        into(trim).add(q.move(D)); into(M.zinc).add(z.move(D)); into(paintOf(frame)).add(fr.move(D));
        put('glass', new THREE.Matrix4().multiplyMatrices(D, T(0, 0.2, fz + 0.075, 0, hw / WIN.w, hh / WIN.h, 1)));
      }
    } else if (r() < 0.5) {
      // châssis de toit
      const n = 1 + Math.floor(r() * 2), sl = Math.atan2(prof[1][1] - prof[0][1], prof[0][0] - prof[1][0]);
      for (let k = 0; k < n; k++) {
        const kx = (r() - 0.5) * (w - 1.8), f = 0.45 + r() * 0.15, m = new THREE.Matrix4().compose(new THREE.Vector3(kx, prof[0][1] + (prof[1][1] - prof[0][1]) * f, prof[0][0] + (prof[1][0] - prof[0][0]) * f), new THREE.Quaternion().setFromEuler(new THREE.Euler(sl - Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1));
        into(M.zinc).add(new Geo().box(-0.42, 0.42, -0.6, 0.6, 0, 0.07, 'b').move(at(m)));
        into(M.iron).add(new Geo().box(-0.35, 0.35, -0.52, 0.52, 0.07, 0.078, 'b').move(at(m)));
      }
    }

    // ------------------------------------------------ souches de cheminée, au droit des murs mitoyens
    const stacks = 1 + Math.floor(r() * 2), flues: [number, number, number][] = [];
    for (let k = 0; k < stacks; k++) {
      const sx = (k ? -1 : 1) * (x - 0.3), sz = (r() - 0.5) * front * 0.7, len = 0.8 + r() * 0.8, y1 = peak + 0.55 + r() * 0.5, y00 = y0 + 0.2, c = new Geo(); flues.push([k ? -1 : 1, sz, len]);
      c.box(-0.22, 0.22, y00, y1, -len / 2, len / 2, 'bd'); c.box(-0.22, 0.22, y00, y1, -len / 2, len / 2, 'frltd');
      c.move(T(sx, 0, sz)); into(r() < 0.65 ? M.brick : wall).add(c.move(H));
      const cap = new Geo(); cap.ring([[0, 0], [0.04, 0.02], [0.05, 0.08], [0, 0.12]], 0.44, len, y1 - 0.16); cap.ring([[0, 0], [0.07, 0.02], [0.07, 0.1], [0, 0.12]], 0.44, len, y1 - 0.02); cap.box(-0.24, 0.24, y1, y1 + 0.095, -len / 2 - 0.02, len / 2 + 0.02, 'd');
      into(trim).add(cap.move(T(sx, 0, sz)).move(H));
      const pots = Math.max(1, Math.round(len / 0.38)), pg = new Geo();
      for (let i = 0; i < pots; i++) { const z = -len / 2 + (len * (i + 0.5)) / pots, h = 0.32 + r() * 0.22; pg.tube([[0, y1 + 0.08, z], [0, y1 + 0.12, z], [0, y1 + h, z]], 0.1, 9); pg.tube([[0, y1 + h, z], [0, y1 + h + 0.05, z]], 0.125, 9); }
      into(M.terracotta).add(pg.move(T(sx, 0, sz)).move(H));
    }
    // antenne râteau
    if (r() < 0.4) {
      const ax = (r() - 0.5) * (w - 1.5), a = new Geo(); a.tube([[ax, peak - 0.2, 0], [ax, peak + 1.7, 0]], 0.016, 5); a.tube([[ax - 0.5, peak + 1.6, 0], [ax + 0.5, peak + 1.6, 0]], 0.01, 4);
      for (let i = 0; i < 7; i++) a.tube([[ax - 0.48 + i * 0.16, peak + 1.6, -0.24 + i * 0.012], [ax - 0.48 + i * 0.16, peak + 1.6, 0.24 - i * 0.012]], 0.007, 4);
      into(M.iron).add(a.move(H));
    }
    // ------------------------------------------------ pignons
    for (const s of [-1, 1] as const) {
      const [eaves, rs] = cover[s < 0 ? 0 : 1], hid = eaves + rs, hidAt = (u: number) => eaves + rs * Math.max(0, 1 - Math.abs(u) / (d / 2)), L = T(s * x, 0, 0, (s * Math.PI) / 2), G = at(L), holes: [number, number, number, number][] = [], gw = new Geo(), gt2 = new Geo();
      const free = hid === 0, span = top - hid, blind = free ? r2() < 0.22 : r2() < 0.6;
      if (!blind) {
        const n = d > 6.5 ? 2 : 1;
        for (let f = free ? -1 : 0; f < floors; f++) for (let c = 0; c < n; c++) {
          const u = n === 1 ? (r2() - 0.5) * 0.6 : (c ? 1 : -1) * d * 0.23, y = f < 0 ? 1.02 : GF + 0.72 + f * FH;
          if ((!free && y < hidAt(Math.abs(u) - WIN.w / 2) + 0.3) || (f < 0 && r2() < 0.3)) continue;
          const m = new THREE.Matrix4().multiplyMatrices(G, T(u, y, 0));
          put(`win_${style}`, m); put(`frame_${style}`, m, frame); put('glass', m); holes.push([u - WIN.w / 2, u + WIN.w / 2, y, y + WIN.h]);
          if (shut) { const o = WIN.w / 2 + 0.03, tilt = 0.05 + r2() * 0.1; put('shutter', new THREE.Matrix4().multiplyMatrices(m, T(o, 0.01, 0, -tilt)), shut); put('shutterL', new THREE.Matrix4().multiplyMatrices(m, T(-o, 0.01, 0, tilt)), shut); }
        }
      } else if (span > 0.8) {
        // mur aveugle : conduits de cheminée en saillie, ancres aux planchers, réclame peinte ou lierre
        let shown = 0;
        for (const [side, sz, len] of flues) if (side === s) { shown = 1; gw.box(-s * sz - len / 2, -s * sz + len / 2, Math.max(0, hid - 2), top - 0.1, 0, 0.13, 'b'); }
        for (let f = 0; f <= floors; f++) { const y = GF + f * FH - 0.15; if (y > hidAt(0.32 * d) + 0.5 && y < top - 0.4) for (const u of [-0.32, 0.32]) walls.tie(new THREE.Matrix4().multiplyMatrices(G, T(0, 0, 0.0)), u * d, y); }
        const size = Math.min(d - 1.4, span - 1.5, 5.2);
        if (!shown && size > 2.4) walls.mural(G, (['quincaillerie', 'garage', 'chapeaux'] as const)[Math.floor(r2() * 3)], 0, Math.max(hid + 0.6, top - 0.9 - size), size);
        if (free) walls.ivy(G, -d / 2 + 0.05, -d / 2 + 0.05 + d * (0.35 + r2() * 0.3), 0, 3 + r2() * 3, r2);
      }
      pierced(gw, -d / 2, d / 2, 0, top, 0, holes);
      if (free) {
        pl.add(new Geo().bar(PROFILES.plinth, -d / 2, d / 2).move(L)); gt2.bar(PROFILES.band, -d / 2, d / 2, 0, GF - 0.02);
        if (quoins) for (const e of [-1, 1]) for (let k = 0, y = 0.6; y < top - 0.5; y += 0.36, k++) { const l = k % 2 ? 0.27 : 0.42; gt2.box(e < 0 ? -d / 2 : d / 2 - l, e < 0 ? -d / 2 + l : d / 2, y, y + 0.335, -0.01, 0.028, 'b'); }
      }
      g.add(gw.move(L)); t.add(gt2.move(L));
    }
    into(wall).add(g.move(H)); into(trim).add(t.move(H)); if (!pl.empty) into(M.plinth).add(pl.move(H));
  }

  /**
   * Murs latéraux et arrière des bâtiments qu'on visite : leurs modèles n'ont d'ouvertures que côté rue.
   * On y pose, par-dessus, ce qu'un tel mur porte dans une vraie rue.
   */
  function dress(k: Footprint, side: 'left' | 'right' | 'back', what: { shutters?: { at: [number, number][]; color: string }; ties?: [number, number][]; mural?: [Mural, number, number, number]; ivy?: [number, number, number, number][]; posters?: [number, number]; service?: number; trellis?: [number, number, number, number][] }) {
    const F = T(k.x, 0, k.z, k.theta), G = F.multiply(side === 'back' ? T(0, 0, -k.d / 2 - 0.012, Math.PI) : T((side === 'left' ? -1 : 1) * (k.w / 2 + 0.012), 0, 0, ((side === 'left' ? -1 : 1) * Math.PI) / 2));
    let seed = Math.abs(Math.floor(k.x * 991 + k.z * 337 + side.length * 77)) + 11; const r: Rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    what.shutters?.at.forEach(([x, y]) => {
      // volets fermés dans leur encadrement
      const m = new THREE.Matrix4().multiplyMatrices(G, T(x, y, 0)), g = new Geo(), hw = WIN.w / 2, e = 0.13;
      g.box(-hw - e, -hw, -0.02, WIN.h + e, 0, 0.05, 'b'); g.box(hw, hw + e, -0.02, WIN.h + e, 0, 0.05, 'b'); g.box(-hw - e, hw + e, WIN.h, WIN.h + e, 0, 0.055, 'b'); g.box(-hw - e - 0.04, hw + e + 0.04, -0.12, -0.01, 0, 0.11, 'b');
      into(M.trims[0]).add(g.move(m));
      put('shutter', new THREE.Matrix4().multiplyMatrices(m, T(0.004, 0.01, 0.012)), what.shutters!.color); put('shutterL', new THREE.Matrix4().multiplyMatrices(m, T(-0.004, 0.01, 0.012)), what.shutters!.color);
    });
    what.ties?.forEach(([x, y]) => walls.tie(G, x, y));
    if (what.mural) walls.mural(G, ...what.mural);
    if (what.posters) walls.posters(G, ...what.posters);
    if (what.service !== undefined) walls.service(G, what.service);
    what.trellis?.forEach((q) => { walls.trellis(G, ...q); walls.ivy(G, q[0] - 0.1, q[1] + 0.1, q[2] - 0.2, (q[3] - q[2]) * 1.15, r, 0.06); });
    what.ivy?.forEach(([x0, x1, y0, h]) => walls.ivy(G, x0, x1, y0, h, r));
  }

  function flush(scene: THREE.Object3D) {
    goods.flush(scene); walls.flush(scene);
    merged.forEach((g, mat) => {
      if (g.empty) return;
      const mesh = new THREE.Mesh(g.build(), mat); mesh.castShadow = mat !== signMat; mesh.receiveShadow = true; scene.add(mesh);
    });
    const pieces: Record<string, [THREE.BufferGeometry, THREE.Material, boolean]> = {};
    (['plain', 'moulded', 'cornice'] as const).forEach((s) => { const p = windowPiece(s); pieces[`win_${s}`] = [p.trim!, M.trims[0], opts.high]; pieces[`frame_${s}`] = [p.frame!, M.paint, false]; pieces.glass ??= [p.glass!, M.glass, false]; });
    const sh = shutterPiece(opts.high ? 20 : 10), shL = sh.clone().applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
    // symétrique : l'ordre des sommets se retourne
    const p = shL.getAttribute('position'), n = shL.getAttribute('normal'), uv = shL.getAttribute('uv');
    for (let i = 0; i < p.count; i += 3) for (const a of [p, n, uv]) for (let k = 0; k < a.itemSize; k++) { const v = a.getComponent(i + 1, k); a.setComponent(i + 1, k, a.getComponent(i + 2, k)); a.setComponent(i + 2, k, v); }
    pieces.shutter = [sh, M.paint, false]; pieces.shutterL = [shL, M.paint, false];
    pieces.rail = [railPiece(), M.iron, false];
    const d = doorPiece(); pieces.door_trim = [d.trim!, M.trims[0], false]; pieces.door_leaf = [d.leaf!, M.paint, false]; pieces.door_iron = [d.iron!, M.iron, false];
    pieces.clear = [new Geo().quad([-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]).build(), M.clear, false];
    const c = new THREE.Color();
    Object.entries(lists).forEach(([k, l]) => {
      const [geo, mat, cast] = pieces[k];
      const im = new THREE.InstancedMesh(geo, mat, l.length);
      l.forEach((s, i) => { im.setMatrixAt(i, s.m); if (s.c) im.setColorAt(i, c.set(s.c)); });
      im.castShadow = cast; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
    });
  }
  return { house, dress, flush, goods, shops };
}
