import * as THREE from 'three';
import { gableEnds, Geo, ridge, roofShell } from './kit';
import { patchShader } from './shaders';
import type { Rnd, Textures } from './textures';

/**
 * Au-delà du quartier : la ville jusqu'à la campagne, puis des collines boisées.
 *
 * Les façades sont des photos du vrai kit (`kit.ts`), une travée par case
 * (`facades.jpg`, tools/quartier/facades.ts) : à cent mètres, elles se
 * confondent avec les immeubles modélisés. Chaque travée tire sa case ; la moitié des
 * cases a un double allumé (`facades-nuit.jpg`) pour le soir.
 * Les arbres sont des images d'arbres scannés, tournées vers le quartier.
 */
export const FACADES = { day: '/quartier/facades.jpg', night: '/quartier/facades-nuit.jpg', trees: '/quartier/arbres-loin.webp' };
const TINTS = ['#dccbab', '#cfb692', '#d6bba8', '#d3cfc2', '#dfd0a8', '#c8ab8c', '#c4c8c3', '#ddd6c8', '#cfae95', '#cdc2a4'];

const PALE = new THREE.Color('#c6c0b4');

export function buildFar(scene: THREE.Scene, tex: Textures, rnd: Rnd, quality: 'high' | 'low', district: { w: number; d: number },
  mats: { tiles: THREE.Material; slate: THREE.Material; brick: THREE.Material; asphalt: THREE.Material; land: THREE.MeshStandardMaterial }, lamps: { x: number; z: number }[] = []): (k: number) => void {
  const high = quality === 'high', R = high ? 300 : 200, step = 38;
  const loader = new THREE.TextureLoader();
  const load = (u: string) => { const t = loader.load(u); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const facade = new THREE.MeshStandardMaterial({ map: load(FACADES.day), emissiveMap: load(FACADES.night), emissive: '#ffffff', emissiveIntensity: 0, vertexColors: true, roughness: 0.85 });
  patchShader(facade, { weather: { value: new THREE.Vector4(0.5, 0.6, 0.5, 0) } });

  // ------------------------------------------------------------ immeubles
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  const c = new THREE.Color();
  const cell = (k: number, row: number, crop = 0.004): [number, number, number, number] => [k / 4 + crop, 1 - (row + 1) / 3 + crop, (k + 1) / 4 - crop, 1 - row / 3 - crop];
  const roofT = new Geo(), roofS = new Geo(), stacks = new Geo();
  const edge = { x: district.w / 2 + 3, z: district.d / 2 + 3 };
  const overlaps = (x: number, z: number, hx: number, hz: number) => Math.abs(x) - hx < edge.x && Math.abs(z) - hz < edge.z;
  const roads: THREE.Matrix4[] = [];
  const built: [number, number, number, number][] = [];

  // les pignons attendent que tous les immeubles soient placés : on sait alors lesquels se voient
  const gables: (() => void)[] = [];
  const hash = (a: number, b: number) => { const t = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return t - Math.floor(t); };

  function building(x: number, z: number, w: number, d: number, floors: number, ry: number) {
    const M = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z), v = new THREE.Vector3(), n = new THREE.Vector3();
    const FH = 2.95, bays = Math.max(1, Math.round(w / 2.2)), bw = w / bays, h = FH * (floors + 1), shut = Math.floor(rnd() * 4), shop = rnd() < 0.3;
    c.set(TINTS[Math.floor(rnd() * TINTS.length)]).lerp(PALE, 0.4);
    const tint = c.clone();
    const q = (a: number[], b: number[], cc: number[], e: number[], u: [number, number, number, number], nn: number[]) => {
      n.set(nn[0], nn[1], nn[2]).transformDirection(M);
      const U = [[u[0], u[1]], [u[2], u[1]], [u[2], u[3]], [u[0], u[3]]], P = [a, b, cc, e];
      for (const i of [0, 1, 2, 0, 2, 3]) { v.set(P[i][0], P[i][1], P[i][2]).applyMatrix4(M); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); uv.push(U[i][0], U[i][1]); col.push(c.r, c.g, c.b); }
    };
    for (const s of [1, -1]) {
      const zf = (s * d) / 2, door = Math.floor(rnd() * bays);
      for (let b = 0; b < bays; b++) for (let f = 0; f <= floors; f++) {
        const x0 = s * (-w / 2 + b * bw), x1 = x0 + s * bw, y0 = f * FH;
        const u = f === 0 ? (s > 0 && b === door ? cell(0, 2) : s > 0 && shop ? cell(2, 2) : cell(1, 2)) : cell(shut, rnd() < 0.42 ? 1 : 0);
        q([x0, y0, zf], [x1, y0, zf], [x1, y0 + FH, zf], [x0, y0 + FH, zf], u, [0, 0, s]);
      }
      gables.push(() => {
        const xs = (s * w) / 2, side = v.set(xs + s * 0.4, 0, 0).applyMatrix4(M).clone(), shown = hash(x + s * 3.1, z);
        c.copy(tint);
        // mur mitoyen, ou un pignon sur quatre : aveugle ; sinon une ou deux travées de fenêtres
        const open = shown > 0.25 && !built.some(([a, b, e, f]) => side.x > a && side.x < e && side.z > b && side.z < f);
        const bays = open ? (shown > 0.55 ? [0, 1, 0, 1, 0] : [0, 0, 1, 0, 0]) : [0], bw = d / bays.length;
        bays.forEach((win, b) => {
          const z0 = s * (d / 2 - b * bw), z1 = z0 - s * bw;
          if (!win) { q([xs, 0, z0], [xs, 0, z1], [xs, h, z1], [xs, h, z0], cell(3, 2, 0.02), [s, 0, 0]); return; }
          for (let f = 0; f <= floors; f++) q([xs, f * FH, z0], [xs, f * FH, z1], [xs, (f + 1) * FH, z1], [xs, (f + 1) * FH, z0], f ? cell(shut, hash(z + f, x + b) < 0.42 ? 1 : 0) : cell(1, 2), [s, 0, 0]);
        });
      });
    }
    // toit : deux pans ou à la Mansart, faîtage, souches
    const tiled = rnd() < 0.62, mans = !tiled && rnd() < 0.5, e = d / 2 + 0.25, rise = d * (tiled ? 0.34 : 0.42), y = h + 0.05;
    const prof: [number, number][] = mans ? [[e, y], [d / 2 - 0.5, y + 2.2], [0, y + 2.8], [-d / 2 + 0.5, y + 2.2], [-e, y]] : [[e, y], [0, y + rise], [-e, y]];
    const g = new Geo(); roofShell(g, prof, w, 0.05, 0.18); ridge(g, w / 2, prof.reduce((m, p) => Math.max(m, p[1]), 0), 0, 0.12);
    (tiled ? roofT : roofS).add(g.move(M));
    // pignons
    const ge = new Geo(); gableEnds(ge, prof.map(([a, b]) => [THREE.MathUtils.clamp(a, -d / 2, d / 2), b - 0.04] as [number, number]), w, h - 0.02);
    const blank = cell(3, 2, 0.05);
    ge.move(M); for (let i = 0; i < ge.p.length; i++) { pos.push(ge.p[i]); nor.push(ge.n[i]); }
    for (let i = 0; i < ge.p.length / 3; i++) { uv.push(blank[0] + (i % 3) * 0.02, blank[1] + (i % 2) * 0.02); col.push(c.r, c.g, c.b); }
    const top = prof.reduce((m, p) => Math.max(m, p[1]), 0);
    for (let k = 0; k < 1 + Math.floor(rnd() * 2); k++) {
      const sx = (k ? -1 : 1) * (w / 2 - 0.35), sz = (rnd() - 0.5) * d * 0.4, l = 0.5 + rnd() * 0.5;
      const s = new Geo().box(sx - 0.24, sx + 0.24, h, top + 0.7 + rnd() * 0.5, sz - l, sz + l, 'd'); s.box(sx - 0.1, sx + 0.1, top + 0.9, top + 1.5, sz - 0.1, sz + 0.1, 'd'); stacks.add(s.move(M));
    }
  }

  for (let gx = -R; gx < R; gx += step) for (let gz = -R; gz < R; gz += step) {
    const cx = gx + step / 2, cz = gz + step / 2, dist = Math.hypot(cx, cz);
    if (overlaps(cx, cz, 0, 0)) continue;
    const Q = new THREE.Quaternion();
    if (!overlaps(gx, cz, 3.5, step / 2 + 3.5)) roads.push(new THREE.Matrix4().compose(new THREE.Vector3(gx, 0.02, cz), Q, new THREE.Vector3(7, 0.04, step + 7)));
    if (!overlaps(cx, gz, step / 2 + 3.5, 3.5)) roads.push(new THREE.Matrix4().compose(new THREE.Vector3(cx, 0.03, gz), Q, new THREE.Vector3(step + 7, 0.04, 7)));
    if (rnd() > Math.max(0, 1.05 - dist / R) * 2.4) continue;
    for (const o of [-12, 0, 12]) { if (!overlaps(gx + 3, cz + o, 1, 1)) lamps.push({ x: gx + 3.1, z: cz + o }); if (!overlaps(cx + o, gz + 3, 1, 1)) lamps.push({ x: cx + o, z: gz + 3.1 }); }
    const half = step / 2 - 4.6;
    for (const axis of [0, 1]) for (const side of [-1, 1]) {
      let u = -half;
      while (u < half - 4.4) {
        const w = Math.min(half - u, [4.4, 6.6, 6.6, 8.8][Math.floor(rnd() * 4)]), d = 8 + rnd() * 2;
        const lx = axis ? u + w / 2 : side * (half - d / 2), lz = axis ? side * (half - d / 2) : u + w / 2, x = cx + lx, z = cz + lz;
        u += w;
        if (w < 4) continue;
        const hx = (axis ? w : d) / 2, hz = (axis ? d : w) / 2;
        if (overlaps(x, z, hx, hz) || rnd() < 0.05) continue;
        if (built.some(([a, b, e, f]) => x - hx < e - 0.05 && x + hx > a + 0.05 && z - hz < f - 0.05 && z + hz > b + 0.05)) continue;
        built.push([x - hx, z - hz, x + hx, z + hz]);
        // la façade regarde la rue de l'îlot ; les hauteurs voisines se suivent
        building(x, z, w, d, Math.max(1, Math.round((dist < 130 ? 2.6 : 1.6) + (rnd() - 0.5) * 2.4)), axis ? (side > 0 ? 0 : Math.PI) : side * Math.PI / 2);
      }
    }
  }
  gables.forEach((f) => f());
  const walls = new THREE.BufferGeometry();
  walls.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); walls.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  walls.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); walls.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  for (const [g, m] of [[walls, facade], [roofT.build(), mats.tiles], [roofS.build(), mats.slate], [stacks.build(), mats.brick]] as [THREE.BufferGeometry, THREE.Material][]) {
    const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; scene.add(o);
  }
  const roadMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#6b6a69', roughness: 0.95 }), roads.length);
  roads.forEach((m, i) => roadMesh.setMatrixAt(i, m)); roadMesh.receiveShadow = true; scene.add(roadMesh);

  // ------------------------------------------------------------ relief : des collines douces, dans la même herbe
  const height = (x: number, z: number) => {
    const r = Math.hypot(x, z), a = Math.atan2(z, x), t = THREE.MathUtils.smoothstep(r, 330, 950);
    const n = 0.5 + 0.25 * Math.sin(a * 3 + 1.3) + 0.16 * Math.sin(a * 7 + r * 0.004) + 0.09 * Math.sin(a * 17 + 2) + 0.06 * Math.sin(x * 0.021) * Math.cos(z * 0.017);
    return t * t * (30 + 125 * n) - 0.4;
  };
  const rings = 26, seg = 120, hp: number[] = [], hu: number[] = [], idx: number[] = [];
  for (let i = 0; i <= rings; i++) for (let k = 0; k <= seg; k++) {
    const r = 320 + (i / rings) ** 1.3 * 1700, a = (k / seg) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    hp.push(x, height(x, z), z); hu.push(x, z);
    if (i < rings && k < seg) { const p = i * (seg + 1) + k, q = p + seg + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  }
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3)); hg.setAttribute('uv', new THREE.Float32BufferAttribute(hu, 2)); hg.setIndex(idx); hg.computeVertexNormals();
  // les collines sont boisées : la même herbe, assombrie, sous les arbres
  const hills = mats.land.clone(); hills.color.set('#6c7a4c'); patchShader(hills, { weather: { value: new THREE.Vector4(1.2, 0, 0, 0.6) } });
  scene.add(new THREE.Mesh(hg, hills));

  // ------------------------------------------------------------ arbres : images de scans, une case par essence
  const COLS = 4;
  const treeMat = new THREE.MeshStandardMaterial({ map: load(FACADES.trees), alphaTest: 0.3, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  const quads = Array.from({ length: COLS }, (_, k) => {
    const g = new THREE.BufferGeometry(), P: number[] = [], U: number[] = [], N: number[] = [];
    for (const t of [0, Math.PI / 2]) {
      const cs = Math.cos(t) * 0.5, sn = Math.sin(t) * 0.5, u0 = k / COLS + 0.002, u1 = (k + 1) / COLS - 0.002;
      const V = [[-cs, 0, -sn, u0, 0], [cs, 0, sn, u1, 0], [cs, 1, sn, u1, 1], [-cs, 1, -sn, u0, 1]];
      for (const i of [0, 1, 2, 0, 2, 3]) { P.push(V[i][0], V[i][1], V[i][2]); U.push(V[i][3], V[i][4]); const nx = V[i][0] * 1.4, nz = V[i][2] * 1.4; N.push(nx, 0.75, nz); }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    return g;
  });
  const lists: { m: THREE.Matrix4; c: THREE.Color }[][] = quads.map(() => []);
  const plant = (x: number, z: number, h: number) => {
    const s = h * (0.8 + rnd() * 0.45);
    lists[Math.floor(rnd() * COLS)].push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, height(x, z) * (Math.hypot(x, z) > 330 ? 1 : 0) - 0.15, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 3), new THREE.Vector3(s, s, s)), c: new THREE.Color().setHSL(0.2 + rnd() * 0.08, 0.12 + rnd() * 0.18, 0.62 + rnd() * 0.25) });
  };
  const n = high ? 8000 : 2600;
  for (let i = 0; i < n; i++) {
    const far = i > n * 0.18, a = rnd() * Math.PI * 2, r = far ? 300 + rnd() ** 1.4 * 800 : 58 + rnd() * (R - 40), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < edge.x + 2 && Math.abs(z) < edge.z + 2) continue;
    if (!far) {
      const mx = ((x + R) % step + step) % step, mz = ((z + R) % step + step) % step;
      if (mx < 5 || mx > step - 5 || mz < 5 || mz > step - 5) continue;                       // jamais sur la chaussée
      if (built.some(([p, q, e, f]) => x > p - 2.2 && x < e + 2.2 && z > q - 2.2 && z < f + 2.2)) continue;
    } else if (Math.sin(x * 0.012) + Math.cos(z * 0.014) + Math.sin((x + z) * 0.03) * 0.5 < -0.4) continue; // clairières
    plant(x, z, far ? 13 : 8);
  }
  lists.forEach((l, k) => {
    if (!l.length) return;
    const im = new THREE.InstancedMesh(quads[k], treeMat, l.length);
    l.forEach((t, i) => { im.setMatrixAt(i, t.m); im.setColorAt(i, t.c); });
    im.castShadow = false; im.receiveShadow = false; scene.add(im);
  });
  void tex;
  return (k) => { facade.emissiveIntensity = Math.max(0, (k - 0.2) / 0.8) * 1.3; };
}
