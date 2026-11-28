import * as THREE from 'three';

/**
 * Retouches de shader des matières de la ville, réunies : une seule fonction `onBeforeCompile` par
 * matière et une clé de cache explicite (`customProgramCacheKey`), pour que les copies préparées
 * d'avance (warmup.ts, `variant`) aboutissent exactement au même programme que l'original.
 *
 *   grain : la photo n'apporte que son grain, la teinte est la couleur moyenne (pbr.ts).
 *
 * N'y ajouter rien dont l'état n'est fixé qu'au rendu (comme les `clippingPlanes` de three) :
 * `compile`/`compileAsync` ne savent pas le préparer, le programme se compilerait en plein parcours.
 */
export interface ShaderPatch {
  grain?: { mean: { value: number }; amount: { value: number } };
}

const patches = new WeakMap<THREE.Material, ShaderPatch>();

/** Ajoute des retouches à une matière (celles déjà posées restent). */
export function patchShader(m: THREE.Material, add: ShaderPatch) {
  const p: ShaderPatch = { ...(patches.get(m) ?? {}), ...add };
  patches.set(m, p);
  m.onBeforeCompile = (shader) => {
    let decl = '';
    if (p.grain) {
      shader.uniforms.grainMean = p.grain.mean;
      shader.uniforms.grainAmount = p.grain.amount;
      decl += 'uniform float grainMean;\nuniform float grainAmount;\n';
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  float grainV = clamp( dot( sampledDiffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) / grainMean, 0.0, 3.0 );
  diffuseColor.rgb *= mix( 1.0, grainV, grainAmount );
#endif`);
    }
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${decl}void main() {`);
  };
  // un programme par combinaison de retouches, partagé par toutes les matières qui l'ont (valeurs en uniformes)
  const key = `quartier:${p.grain ? 'grain' : ''}`;
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
}

/** Les copies (variantes compilées d'avance) gardent les retouches de l'original. */
export function copyPatch(from: THREE.Material, to: THREE.Material) {
  const p = patches.get(from);
  if (p) patchShader(to, p);
}
