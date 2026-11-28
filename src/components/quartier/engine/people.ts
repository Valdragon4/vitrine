import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Personnages MakeHuman (tools/quartier/passants.py) : un maillage skinné par personne, squelette
 * « game_engine » de MPFB. Aucune animation dans le fichier : on oriente les os depuis le code,
 * comme le moteur faisait déjà tourner les membres des personnages simples (capsules).
 *
 * Repère du personnage (celui des capsules) : il regarde +z, y vers le haut. Son côté gauche
 * anatomique (os `_l`) est en +x. Une direction de membre est un vecteur unitaire dans ce repère ;
 * (0, -1, 0) : bras ou jambe tendus vers le bas.
 */

const LIMBS = ['upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r'] as const;
type Limb = typeof LIMBS[number];
const CHILD: Record<Limb, string> = {
  upperarm_l: 'lowerarm_l', upperarm_r: 'lowerarm_r', lowerarm_l: 'hand_l', lowerarm_r: 'hand_r',
  thigh_l: 'calf_l', thigh_r: 'calf_r', calf_l: 'foot_l', calf_r: 'foot_r',
};
/** Ordre d'application : un os avant ses enfants. */
const ORDER: Limb[] = ['upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r', 'thigh_l', 'calf_l', 'thigh_r', 'calf_r'];
const PARENT_LIMB: Partial<Record<Limb, Limb>> = { lowerarm_l: 'upperarm_l', lowerarm_r: 'upperarm_r', calf_l: 'thigh_l', calf_r: 'thigh_r' };

/**
 * Main qui tient un objet : `dir` direction des doigts, `palm` normale de la paume (de la paume vers
 * l'objet), `curl` fermeture des doigts (0 ouverte, 1 refermée autour d'un téléphone).
 */
export interface Grip { dir: THREE.Vector3; palm: THREE.Vector3; curl: number }

export type Pose = Partial<Record<Limb, THREE.Vector3>> & { headPitch?: number; hand_l?: Grip; hand_r?: Grip };

export interface Body {
  root: THREE.Object3D;
  mesh: THREE.SkinnedMesh;
  /** Hauteur des hanches au repos (pour asseoir le personnage). */
  hipY: number;
  /** Hauteur du sommet du crâne au repos (pour y poser un chapeau). */
  headTop: number;
  pose(p: Pose): void;
  /**
   * Bras tendu vers un point (repère du personnage), coude vers `pole` : écrit les directions du bras
   * et de l'avant-bras dans `p`. Côté `l` : gauche anatomique, en +x.
   */
  reach(side: 'l' | 'r', target: THREE.Vector3, pole: THREE.Vector3, p: Pose): void;
  /**
   * La main saisit un objet : le creux de la paume se pose en `at` (repère du personnage), doigts vers
   * `dir`, paume tournée vers `palm` ; le bras s'y ajuste (coude vers `pole`). Écrit dans `p`.
   */
  grip(side: 'l' | 'r', at: THREE.Vector3, dir: THREE.Vector3, palm: THREE.Vector3, pole: THREE.Vector3, curl: number, p: Pose): void;
}

const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const;
/**
 * Flexion de chaque phalange, main refermée (rad). Le pouce part dans l'autre sens : il reste derrière
 * l'objet, le long du bord proche, au lieu de passer devant (il cachait l'écran du téléphone).
 */
const CURL = [0.95, 1.15, 0.75], THUMB = [-0.8, -0.45, -0.2];

interface Rest { bone: THREE.Bone; parentWorld: THREE.Quaternion; world: THREE.Quaternion; dir: THREE.Vector3 }

const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);

/** Un personnage prêt à poser, cloné d'un modèle (`passant_<n>` du glTF). */
export function makeBody(template: THREE.Object3D): Body {
  const root = cloneSkinned(template);
  root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);
  let mesh: THREE.SkinnedMesh | null = null;
  const bones = new Map<string, THREE.Bone>();
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh;
    // GLTFLoader rend uniques les noms en double : les os du 2e personnage s'appellent `upperarm_l_1`…
    if ((o as THREE.Bone).isBone) {
      const name = o.name.replace(/_\d+$/, '');
      if (!bones.has(name)) bones.set(name, o as THREE.Bone);
      if (!bones.has(o.name)) bones.set(o.name, o as THREE.Bone);
    }
  });
  if (!mesh) throw new Error('personnage sans maillage skinné');
  // Squelette recalculé une fois par pose, pas à chaque passe de rendu : three le refait à chaque appel
  // de renderer.render (scène, ombre, normales du GTAO), 50 personnages × 53 os, trois fois par image.
  const skeleton = (mesh as THREE.SkinnedMesh).skeleton, computeBones = skeleton.update.bind(skeleton);
  let dirty = true;
  skeleton.update = () => { if (dirty) { computeBones(); dirty = false; } };
  // dessinés à la suite des autres objets : la matière des normales du GTAO (partagée) ne change de
  // programme qu'une fois, au lieu d'alterner entre objets skinnés et non skinnés
  (mesh as THREE.SkinnedMesh).renderOrder = 1;
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const local = (o: THREE.Object3D, q: THREE.Quaternion) => {
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    m.decompose(v1, q, new THREE.Vector3());
    return q;
  };
  const pos = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv);
  const rest = new Map<string, Rest>();
  const remember = (name: string, child?: string) => {
    const bone = bones.get(name);
    if (!bone || !bone.parent) throw new Error(`os « ${name} » introuvable`);
    const dir = child && bones.get(child) ? pos(bones.get(child)!).sub(pos(bone)).normalize() : new THREE.Vector3(0, 1, 0);
    rest.set(name, { bone, parentWorld: local(bone.parent, new THREE.Quaternion()), world: local(bone, new THREE.Quaternion()), dir });
  };
  LIMBS.forEach((l) => remember(l, CHILD[l]));
  remember('head');
  const hipY = pos(bones.get('thigh_l')!).y;
  // sommet du crâne : la tête (os) est à la base du crâne ; le visage fait ~0,23 m
  const headTop = pos(bones.get('head')!).y + 0.2;
  const arm = (side: 'l' | 'r') => {
    const s = pos(bones.get(`upperarm_${side}`)!), e = pos(bones.get(`lowerarm_${side}`)!), h = pos(bones.get(`hand_${side}`)!);
    return { shoulder: s, l1: e.distanceTo(s), l2: h.distanceTo(e) };
  };
  const arms = { l: arm('l'), r: arm('r') };
  // mains au repos : direction des doigts, normale de la paume (mesurée sur l'index et l'auriculaire)
  const hand = (side: 'l' | 'r') => {
    const h = pos(bones.get(`hand_${side}`)!), m = pos(bones.get(`middle_01_${side}`)!);
    const dir = m.clone().sub(h), len = dir.length(); dir.normalize();
    const across = pos(bones.get(`index_01_${side}`)!).sub(pos(bones.get(`pinky_01_${side}`)!));
    // côté gauche en +x : doigts × (index − auriculaire) sort par la paume ; côté droit, l'inverse
    const palm = side === 'l' ? dir.clone().cross(across) : across.clone().cross(dir);
    palm.addScaledVector(dir, -palm.dot(dir)).normalize();
    remember(`hand_${side}`, `middle_01_${side}`);
    const chain = (names: string[]) => names.map((n) => { remember(n); return rest.get(n)!; });
    return {
      dir, palm,
      /** du poignet au creux de la paume, le long des doigts ; et de l'axe de l'os à la surface de la paume */
      reachIn: len * 0.55, thick: 0.016,
      fingers: FINGERS.map((f) => chain([1, 2, 3].map((k) => `${f}_0${k}_${side}`))),
      thumb: chain([1, 2, 3].map((k) => `thumb_0${k}_${side}`)),
    };
  };
  const hands = { l: hand('l'), r: hand('r') };
  const restLocal = new Map([...rest].map(([k, r]) => [k, r.bone.quaternion.clone()]));
  const restQ = new Map([...rest.values()].map((r) => [r, r.bone.quaternion.clone()]));
  // l'angle d'Euler des os posés n'est jamais lu : three le recalculait à chaque écriture du quaternion
  // (setFromRotationMatrix), des milliers de fois par image pour 50 personnages
  const noop = () => {};
  rest.forEach((r) => r.bone.quaternion._onChange(noop));
  const gripping = { l: false, r: false };
  const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), vc = new THREE.Vector3(), vd = new THREE.Vector3(), vn = new THREE.Vector3();
  /** Rotation qui amène le repère (d0, n0) sur (d1, n1). */
  const frame = (d0: THREE.Vector3, n0: THREE.Vector3, d1: THREE.Vector3, n1: THREE.Vector3, out: THREE.Quaternion) => {
    m1.makeBasis(d0, n0, vc.crossVectors(d0, n0));
    vd.copy(d1).normalize(); vn.copy(n1).addScaledVector(vd, -n1.dot(vd)).normalize();
    m2.makeBasis(vd, vn, vc.crossVectors(vd, vn));
    return out.setFromRotationMatrix(m2.multiply(m1.transpose()));
  };
  /** Pose d'une main (et de ses doigts) ; sans prise, main et doigts au repos. */
  const poseHand = (side: 'l' | 'r', g: Grip | undefined) => {
    const H = hands[side], r = rest.get(`hand_${side}`)!;
    const all = [r, ...H.fingers.flat(), ...H.thumb];
    if (!g) {
      // main au repos : rien à faire si elle l'était déjà (cas de presque tous les personnages)
      if (gripping[side]) { all.forEach((x) => x.bone.quaternion.copy(restQ.get(x)!)); gripping[side] = false; }
      return;
    }
    gripping[side] = true;
    const lower = applied.get(`lowerarm_${side}`)!;
    const parentNow = new THREE.Quaternion().copy(r.parentWorld).premultiply(lower);
    const Q = frame(H.dir, H.palm, g.dir, g.palm, new THREE.Quaternion());
    r.bone.quaternion.copy(parentNow.clone().invert()).multiply(Q).multiply(r.world);
    // flexion : autour de doigts × paume (tourne le bout des doigts vers la paume), cumulée par phalange
    const axis = new THREE.Vector3().crossVectors(H.dir, H.palm).normalize().applyQuaternion(Q);
    const bend = (chain: Rest[], angles: number[]) => {
      let cum = 0;
      chain.forEach((x, k) => {
        const before = new THREE.Quaternion().setFromAxisAngle(axis, cum).multiply(Q);
        cum += angles[k] * g.curl;
        const after = new THREE.Quaternion().setFromAxisAngle(axis, cum).multiply(Q);
        const pw = before.clone().multiply(x.parentWorld), w = after.multiply(x.world);
        x.bone.quaternion.copy(pw.invert()).multiply(w);
      });
    };
    H.fingers.forEach((c) => bend(c, CURL));
    bend(H.thumb, THUMB);
  };

  /** Rotation déjà appliquée à chaque os (repère du personnage), pour ses enfants. */
  const applied = new Map<string, THREE.Quaternion>();
  return {
    root, mesh: mesh as THREE.SkinnedMesh, hipY, headTop,
    reach(side, target, pole, p) {
      // deux os : coude sur le cercle d'intersection des deux sphères, du côté de `pole`
      const { shoulder, l1, l2 } = arms[side];
      const to = new THREE.Vector3().subVectors(target, shoulder);
      const d = THREE.MathUtils.clamp(to.length(), 0.05, l1 + l2 - 0.001);
      to.setLength(d);
      const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), r = Math.sqrt(Math.max(0, l1 * l1 - a * a));
      const axis = to.clone().normalize();
      const side2 = pole.clone().addScaledVector(axis, -pole.dot(axis)).normalize();
      const elbow = shoulder.clone().addScaledVector(axis, a).addScaledVector(side2, r);
      p[`upperarm_${side}`] = elbow.clone().sub(shoulder).normalize();
      p[`lowerarm_${side}`] = shoulder.clone().add(to).sub(elbow).normalize();
    },
    grip(side, at, dir, palm, pole, curl, p) {
      const H = hands[side];
      // l'axe de l'os passe dans l'épaisseur de la main, sous la surface de la paume
      const wrist = at.clone().addScaledVector(palm, -H.thick).addScaledVector(dir, -H.reachIn);
      this.reach(side, wrist, pole, p);
      p[`hand_${side}`] = { dir, palm, curl };
    },
    pose(p) {
      dirty = true;
      applied.clear();
      for (const l of ORDER) {
        const r = rest.get(l)!;
        const up = PARENT_LIMB[l] ? applied.get(PARENT_LIMB[l]!) : undefined;
        // direction actuelle (après le parent), puis rotation vers la direction voulue
        const cur = v1.copy(r.dir); if (up) cur.applyQuaternion(up);
        const want = p[l];
        const turn = want ? q1.setFromUnitVectors(cur, want) : q1.identity();
        const total = new THREE.Quaternion().multiplyQuaternions(turn, up ?? q2.identity());
        applied.set(l, total);
        // nouveau local = parent⁻¹ · (rotation totale · monde au repos) ; le parent a tourné de `up`
        const parentNow = q2.copy(r.parentWorld); if (up) parentNow.premultiply(up);
        r.bone.quaternion.copy(parentNow.invert()).multiply(total).multiply(r.world);
      }
      const h = rest.get('head')!;
      if (p.headPitch) {
        q1.setFromAxisAngle(X, p.headPitch);
        h.bone.quaternion.copy(q2.copy(h.parentWorld).invert()).multiply(q1).multiply(h.world);
      } else h.bone.quaternion.copy(restLocal.get('head')!);
      poseHand('l', p.hand_l); poseHand('r', p.hand_r);
    },
  };
}

/** Direction d'un membre de capsule (pivot à l'épaule ou à la hanche, pendant vers le bas). */
export function limbDir(rx: number, rz: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(0, -1, 0).applyEuler(new THREE.Euler(rx, 0, rz));
}

/** Tibia : il suit la cuisse vers l'arrière, reste vertical quand elle monte vers l'avant (genou plié). */
export function shinDir(thigh: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  const k = THREE.MathUtils.clamp(thigh.z * 1.6, 0, 1);
  return out.copy(thigh).lerp(v1.set(0, -1, 0.02), k).normalize();
}

/** Matières des personnages : découpe alpha (cheveux) au lieu du mélange, ombres comprises. */
export function prepareTemplates(root: THREE.Object3D, high: boolean): THREE.Object3D[] {
  const templates = root.children.filter((c) => c.name.startsWith('passant_'));
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    m.castShadow = high; m.receiveShadow = true;
    const mat = m.material as THREE.MeshStandardMaterial;
    mat.transparent = false; mat.depthWrite = true; mat.alphaTest = 0.5;
    mat.roughness = 0.8; mat.metalness = 0; mat.envMapIntensity = 0.8;
    mat.needsUpdate = true;
  });
  return templates;
}
