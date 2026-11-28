import * as THREE from 'three';

/**
 * Retouches de shader des matières de la ville, réunies : une seule fonction `onBeforeCompile` par
 * matière et une clé de cache explicite (`customProgramCacheKey`), pour que les copies préparées
 * d'avance (warmup.ts, `variant`) aboutissent exactement au même programme que l'original.
 *
 *   grain : la photo n'apporte que son grain, la teinte est la couleur moyenne (pbr.ts) ;
 *   découpe : la matière ne s'affiche pas dans une boîte (repère d'un bâtiment), pour ouvrir un
 *     passage qu'un modèle exporté bouche (keys.ts). Remplace les `clippingPlanes` de three, que
 *     `compile`/`compileAsync` ne savent pas préparer (l'état de découpe n'est fixé qu'au rendu).
 */
export interface ShaderPatch {
  grain?: { mean: { value: number }; amount: { value: number } };
  cut?: { inv: { value: THREE.Matrix4 }; min: { value: THREE.Vector3 }; max: { value: THREE.Vector3 } };
}

const patches = new WeakMap<THREE.Material, ShaderPatch>();

/** Ajoute des retouches à une matière (celles déjà posées restent). */
export function patchShader(m: THREE.Material, add: ShaderPatch) {
  const p: ShaderPatch = { ...(patches.get(m) ?? {}), ...add };
  patches.set(m, p);
  m.onBeforeCompile = (shader) => {
    let decl = '', body = '';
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
    if (p.cut) {
      shader.uniforms.cutInv = p.cut.inv;
      shader.uniforms.cutMin = p.cut.min;
      shader.uniforms.cutMax = p.cut.max;
      decl += 'uniform mat4 cutInv;\nuniform vec3 cutMin;\nuniform vec3 cutMax;\nvarying vec3 vCutPos;\n';
      body += '{ vec3 cp = ( cutInv * vec4( vCutPos, 1.0 ) ).xyz; if ( all( greaterThan( cp, cutMin ) ) && all( lessThan( cp, cutMax ) ) ) discard; }\n';
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying vec3 vCutPos;\nvoid main() {')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vCutPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    }
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${decl}void main() {\n${body}`);
  };
  // un programme par combinaison de retouches, partagé par toutes les matières qui l'ont (valeurs en uniformes)
  const key = `quartier:${p.grain ? 'grain' : ''}:${p.cut ? 'decoupe' : ''}`;
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
}

/** Les copies (variantes compilées d'avance) gardent les retouches de l'original. */
export function copyPatch(from: THREE.Material, to: THREE.Material) {
  const p = patches.get(from);
  if (p) patchShader(to, p);
}
