import * as THREE from 'three';

/**
 * Retouches de shader des matières de la ville, réunies : une seule fonction `onBeforeCompile` par
 * matière et une clé de cache explicite (`customProgramCacheKey`), pour que les copies préparées
 * d'avance (warmup.ts, `variant`) aboutissent exactement au même programme que l'original.
 *
 *   grain    : la photo n'apporte que son grain, la teinte est la couleur moyenne (pbr.ts). La photo
 *              est lue à deux échelles mêlées par un bruit : sa répétition ne se voit plus.
 *   weather  : usure liée à la place dans la ville, pas à la texture : nappes de teinte sur plusieurs
 *              mètres, salissure au pied des murs, coulures verticales, mousse sur les toits.
 *   interior : derrière chaque vitre, une pièce en trompe-l'œil (parallaxe calculée, aucun volume),
 *              avec rideaux, meubles, et une lampe qui s'allume le soir.
 *
 * N'y ajouter rien dont l'état n'est fixé qu'au rendu (comme les `clippingPlanes` de three) :
 * `compile`/`compileAsync` ne savent pas le préparer, le programme se compilerait en plein parcours.
 */
export interface ShaderPatch {
  grain?: { mean: { value: number }; amount: { value: number } };
  /** nappes, salissure du pied, coulures, mousse (0 à 1) */
  weather?: { value: THREE.Vector4 };
  /** `night` : 0 le jour, 1 la nuit (partagé) ; `shop` : 1 pour une vitrine */
  interior?: { night: { value: number }; shop: { value: number } };
  /** étalage de vitrine : éclairé d'en haut par ses spots, faiblement le jour, franchement le soir */
  glow?: { night: { value: number } };
}

const patches = new WeakMap<THREE.Material, ShaderPatch>();

const NOISE = `
float qHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float qNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(qHash(i), qHash(i + vec3(1,0,0)), f.x), mix(qHash(i + vec3(0,1,0)), qHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(qHash(i + vec3(0,0,1)), qHash(i + vec3(1,0,1)), f.x), mix(qHash(i + vec3(0,1,1)), qHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

const ROOM = `
uniform float roomNight; uniform float roomShop;
varying vec3 vRoomP; varying vec3 vRoomD; varying float vRoomSeed;
float qRect(vec2 p, vec2 a, vec2 b) { vec2 s = smoothstep(a - 0.01, a + 0.01, p) * (1.0 - smoothstep(b - 0.01, b + 0.01, p)); return s.x * s.y; }
/** couleur de la pièce vue par la vitre, et la part de lumière qu'elle reçoit */
vec3 qRoom(out float shine) {
  float s = vRoomSeed, s2 = fract(s * 17.31), s3 = fract(s * 91.7), s4 = fract(s * 311.3);
  vec3 lo = roomShop > 0.5 ? vec3(-3.4, -0.62, 0.0) : vec3(-1.5 - s2, -0.92, 0.0);
  vec3 hi = roomShop > 0.5 ? vec3(3.4, 2.5, 4.6) : vec3(1.4 + s3, 1.85, 3.0 + s2 * 1.5);
  vec3 o = clamp(vRoomP, lo + 0.001, hi - 0.001), d = normalize(vRoomD);
  d.z = max(d.z, 0.02);
  vec3 t = mix((lo - o) / min(d, -1e-4), (hi - o) / max(d, 1e-4), step(0.0, d));
  t = mix(t, vec3(1e3), step(abs(d), vec3(1e-4)));
  float k = min(t.x, min(t.y, t.z));
  vec3 p = o + d * k;
  vec3 wall = mix(vec3(0.78, 0.70, 0.58), mix(vec3(0.62, 0.68, 0.70), vec3(0.72, 0.50, 0.42), step(0.7, s2)), step(0.45, s3));
  vec3 c = wall;
  if (k == t.y) c = d.y > 0.0 ? vec3(0.85, 0.82, 0.76) : mix(vec3(0.34, 0.21, 0.12), vec3(0.42, 0.28, 0.17), step(0.5, fract(p.x * 3.5 + floor(p.z) * 0.5)));
  else {
    vec2 q = k == t.z ? p.xy : vec2(p.z, p.y);
    if (roomShop > 0.5) {
      // étagères garnies
      float rw = floor((q.y + 0.6) * 2.4); vec2 g = vec2(q.x * (6.0 + 4.0 * qHash(vec3(rw, s, 4.0))) + rw * 0.37, (q.y + 0.6) * 2.4); vec2 id = floor(g); vec2 f = fract(g);
      float h = qHash(vec3(id, s * 50.0)), top = 0.38 + 0.34 * qHash(vec3(floor(id.x / 3.0), id.y, s * 20.0)) + 0.1 * h;
      vec3 idg = vec3(floor(id.x / 3.0), id.y, s); // par groupes de trois : des produits rangés, pas des confettis
      vec3 item = 0.16 + 0.5 * vec3(qHash(idg + 1.0), qHash(idg + 2.0), qHash(idg + 3.0));
      item = mix(vec3(dot(item, vec3(0.333))) * 1.15, item, 0.34) * (0.75 + 0.5 * h) * (0.72 + 0.45 * sin(f.x * 3.14159));
      float on = step(0.1, f.x) * step(f.x, 0.9) * step(0.1, f.y) * step(f.y, 0.1 + top) * step(0.12, h) * step(q.y, 1.9);
      c = mix(c * 0.55, item, on); c = mix(c, vec3(0.30, 0.20, 0.12), step(f.y, 0.1) * step(q.y, 1.95));
    } else {
      // meuble bas, tableaux, porte
      c = mix(c, vec3(0.22, 0.13, 0.08), qRect(q, vec2(-1.1 + s2, -0.92), vec2(0.3 + s2, 0.05 + s3 * 0.9)));
      float shelf = qRect(q, vec2(-1.0 + s2, -0.8), vec2(0.2 + s2, -0.02 + s3 * 0.85));
      vec2 g = vec2(q.x * 16.0, q.y * 3.2);
      c = mix(c, 0.2 + 0.5 * vec3(qHash(vec3(floor(g), s)), qHash(vec3(floor(g), s2)), qHash(vec3(floor(g), s3))), shelf * step(0.4, s4) * step(0.12, fract(g.y)) * 0.9);
      c = mix(c, mix(vec3(0.75, 0.68, 0.5), vec3(0.25, 0.32, 0.38), s4), qRect(q, vec2(0.55 - s4, 0.45), vec2(1.05 - s4 * 0.8, 1.05)));
    }
  }
  vec3 lamp = roomShop > 0.5 ? vec3(clamp(p.x, -2.4, 2.4), 2.3, 2.0) : vec3(s2 - 0.5, 1.25, 1.5);
  float r = distance(p, lamp);
  shine = roomShop > 0.5 ? 0.95 / (0.8 + r * r * 0.4) : 1.7 / (0.5 + r * r);
  // coins plus sombres
  vec3 e = min(p - lo, hi - p); shine *= 0.55 + 0.45 * smoothstep(0.0, 0.5, min(max(e.x, e.y), min(max(e.y, e.z), max(e.x, e.z))));
  return c;
}
`;

/** Ajoute des retouches à une matière (celles déjà posées restent). */
export function patchShader(m: THREE.Material, add: ShaderPatch) {
  const p: ShaderPatch = { ...(patches.get(m) ?? {}), ...add };
  patches.set(m, p);
  m.onBeforeCompile = (shader) => {
    let decl = '';
    if (p.weather || p.interior || p.grain) decl += NOISE;
    if (p.weather || p.grain) {
      decl += 'varying vec3 vWorldQ;\n';
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 vWorldQ;\nvoid main() {').replace('#include <project_vertex>', `#include <project_vertex>
  vec4 wq = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    wq = instanceMatrix * wq;
  #endif
  vWorldQ = ( modelMatrix * wq ).xyz;`);
    }
    if (p.grain) {
      shader.uniforms.grainMean = p.grain.mean;
      shader.uniforms.grainAmount = p.grain.amount;
      decl += 'uniform float grainMean;\nuniform float grainAmount;\n';
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
  vec3 lumQ = vec3( 0.2126, 0.7152, 0.0722 );
  float grainA = dot( texture2D( map, vMapUv ).rgb, lumQ );
  float grainB = dot( texture2D( map, vMapUv * 0.413 + vec2( 0.37, 0.71 ) ).rgb, lumQ );
  float grainV = clamp( mix( grainA, grainB, smoothstep( 0.35, 0.65, qNoise( vWorldQ * 0.8 ) ) ) / grainMean, 0.0, 3.0 );
  diffuseColor.rgb *= mix( 1.0, grainV, grainAmount );
#endif`);
    }
    if (p.weather) {
      shader.uniforms.weatherQ = p.weather;
      decl += 'uniform vec4 weatherQ;\n';
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {
    float big = qNoise( vWorldQ * 0.33 ) * 0.6 + qNoise( vWorldQ * 1.1 + 7.0 ) * 0.4;
    diffuseColor.rgb *= 1.0 + ( big - 0.5 ) * 0.7 * weatherQ.x;
    float foot = smoothstep( 1.5, 0.1, vWorldQ.y + ( qNoise( vWorldQ * vec3( 2.2, 1.2, 2.2 ) ) - 0.5 ) * 1.1 ) * weatherQ.y;
    diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.52, 0.49, 0.43 ), foot );
    float run = smoothstep( 0.62, 0.9, qNoise( vec3( vWorldQ.x * 5.5, vWorldQ.y * 0.22, vWorldQ.z * 5.5 ) ) ) * weatherQ.z;
    diffuseColor.rgb *= 1.0 - run * 0.3;
    float moss = smoothstep( 0.52, 0.8, qNoise( vWorldQ * 0.7 + 3.0 ) * 0.65 + qNoise( vWorldQ * 4.0 ) * 0.35 ) * weatherQ.w;
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.105, 0.112, 0.07 ), moss * 0.75 );
  }`);
    }
    if (p.interior) {
      shader.uniforms.roomNight = p.interior.night; shader.uniforms.roomShop = p.interior.shop;
      decl += ROOM;
      shader.vertexShader = shader.vertexShader.replace('void main() {', `varying vec3 vRoomP; varying vec3 vRoomD; varying float vRoomSeed;
float qSeed(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
void main() {`).replace('#include <project_vertex>', `#include <project_vertex>
  // repère de la vitre : ses axes viennent de la normale (toutes les façades sont verticales)
  mat4 roomM = modelMatrix;
  #ifdef USE_INSTANCING
    roomM = modelMatrix * instanceMatrix;
  #endif
  vec3 roomW = ( roomM * vec4( transformed, 1.0 ) ).xyz, roomO = roomM[3].xyz;
  vec3 roomN = normalize( roomM[2].xyz ), roomR = normalize( roomM[0].xyz ), roomV = roomW - cameraPosition;
  vRoomP = vec3( dot( roomW - roomO, roomR ), roomW.y - roomO.y, 0.0 );
  vRoomD = vec3( dot( roomV, roomR ), roomV.y, -dot( roomV, roomN ) );
  vRoomSeed = qSeed( floor( roomO * 3.0 + 0.5 ) );`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    float shine; vec3 room = qRoom( shine );
    float sA = fract( vRoomSeed * 7.77 ), sB = fract( vRoomSeed * 43.1 );
    float lit = roomShop > 0.5 ? smoothstep( 0.02, 0.3, roomNight ) : smoothstep( sA * 1.7 - 0.02, sA * 1.7 + 0.08, roomNight );
    vec3 warm = mix( vec3( 1.0, 0.56, 0.24 ), vec3( 1.0, 0.76, 0.5 ), sB );
    vec3 inner = room * ( 0.05 * ( 1.0 - 0.8 * roomNight ) * vec3( 0.8, 0.9, 1.0 ) + shine * warm * lit * ( roomShop > 0.5 ? 1.15 : 0.9 ) );
    if ( roomShop < 0.5 ) {
      // rideaux : ouverts sur les côtés, ou tirés (voilage) une fois sur trois
      float x = abs( vRoomP.x ), open = 0.2 + 0.22 * sB, fold = 0.5 + 0.5 * sin( vRoomP.x * 62.0 + sin( vRoomP.y * 3.0 + sB * 9.0 ) * 0.7 );
      float drawn = step( 0.68, fract( vRoomSeed * 131.0 ) );
      float cur = max( drawn * 0.86, smoothstep( open - 0.015, open + 0.015, x + 0.02 * sin( vRoomP.y * 2.6 ) ) * step( 0.25, sB ) );
      vec3 cloth = mix( vec3( 0.86, 0.83, 0.76 ), mix( vec3( 0.55, 0.42, 0.33 ), vec3( 0.45, 0.52, 0.55 ), sA ), step( 0.55, sB ) * ( 1.0 - drawn ) );
      vec3 lum = cloth * ( 0.55 + 0.45 * fold ) * ( 0.1 * ( 1.0 - 0.9 * roomNight ) * vec3( 0.85, 0.93, 1.0 ) + lit * warm * 0.55 );
      inner = mix( inner, lum, cur );
    }
    totalEmissiveRadiance += inner;
  }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  // verre ancien : légèrement ondulé, et jamais tout à fait d'aplomb
  normal = normalize( normal + 0.012 * vec3( sin( vRoomP.y * 9.0 + vRoomSeed * 40.0 ), sin( vRoomP.x * 7.0 + vRoomSeed * 70.0 ), 0.0 ) + 0.03 * vec3( fract( vRoomSeed * 19.0 ) - 0.5, fract( vRoomSeed * 29.0 ) - 0.5, 0.0 ) );`);
    }
    if (p.glow) {
      shader.uniforms.glowNight = p.glow.night;
      decl += 'uniform float glowNight;\n';
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', `{
    float up = inverseTransformDirection( normal, viewMatrix ).y;
    totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.8, 0.56 ) * ( 0.5 + 0.5 * up ) * ( 0.16 + 0.85 * smoothstep( 0.02, 0.3, glowNight ) );
  }
#include <lights_fragment_begin>`);
    }
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${decl}void main() {`);
  };
  // un programme par combinaison de retouches, partagé par toutes les matières qui l'ont (valeurs en uniformes)
  const key = `quartier:${p.grain ? 'grain' : ''}${p.weather ? 'weather' : ''}${p.interior ? 'interior' : ''}${p.glow ? 'glow' : ''}`;
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
}

/** Les copies (variantes compilées d'avance) gardent les retouches de l'original. */
export function copyPatch(from: THREE.Material, to: THREE.Material) {
  const p = patches.get(from);
  if (p) patchShader(to, p);
}
