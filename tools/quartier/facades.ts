// @ts-nocheck
// Photographie des façades du moteur (kit.ts) pour la ville lointaine : 4 × 3 cases, de jour et de nuit.
// Se regroupe avec esbuild, se charge dans une page vide (Playwright) ; window.run() rend les deux images.
import * as THREE from 'three';
import { windowPiece, shutterPiece, doorPiece, Geo, pierced, WIN, DOOR } from '../../src/components/quartier/engine/kit';
import { patchShader } from '../../src/components/quartier/engine/shaders';
import { makeHouses } from '../../src/components/quartier/engine/houses';
const CW=256, CH=344, BW=2.2, BH=2.95;
(window as any).run=()=>{
  const r=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true}); r.setSize(1024,CH*3,false); r.shadowMap.enabled=true; r.toneMapping=THREE.NoToneMapping; r.autoClear=false;
  const night={value:0}; const S=(c:string)=>new THREE.MeshStandardMaterial({color:c,roughness:.8});
  const glass=S('#1c2730'); glass.roughness=.3; patchShader(glass,{interior:{night,shop:{value:0}}}); const shop=S('#1c2730'); shop.roughness=.3; patchShader(shop,{interior:{night,shop:{value:1}}});
  const wall=S('#ffffff'), trim=S('#e4dece'), white=S('#e6e2d8');
  const scenes:THREE.Scene[]=[]; const sunI:THREE.Light[]=[];
  const add=(s:THREE.Scene,g:THREE.BufferGeometry,m:THREE.Material,x=0,y=0,z=0,sx=1,sy=1)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,1);o.castShadow=o.receiveShadow=true;s.add(o);return o};
  const wins=['moulded','moulded','cornice','plain'] as const, sh=['#8fa3ad','#8d9d86','#a8564c',null];
  for(let c=0;c<12;c++){
    const s=new THREE.Scene(); scenes.push(s); s.background=new THREE.Color(1,1,1);
    const sun=new THREE.DirectionalLight('#ffffff',2.3); sun.position.set(-3,6,7); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); Object.assign(sun.shadow.camera,{left:-3,right:3,top:4,bottom:-4,near:.1,far:30}); sun.shadow.radius=4; const hemi=new THREE.HemisphereLight('#ffffff','#b8b0a4',1.55); s.add(sun,hemi); sunI.push(sun,hemi);
    const g=new Geo(); const ox=c*37.7+3; // graine de pièce différente
    const row=Math.floor(c/4), k=c%4; const grp=new THREE.Scene();
    const W=(y:number,shut:string|null,st:any)=>{pierced(g,-BW/2,BW/2,0,BH,0,[[-WIN.w/2,WIN.w/2,y,y+WIN.h]]);const p=windowPiece(st);add(s,p.trim!,trim,0,y);add(s,p.frame!,white,0,y);add(s,p.glass!,glass,0,y);
      if(shut){const m=S(shut),q=shutterPiece(24);add(s,q,m,WIN.w/2+.03,y+.01);const f=add(s,q,m,-WIN.w/2-.03,y+.01,0);f.scale.x=-1;(m as any).side=THREE.DoubleSide;}};
    if(row<2) W(.72,sh[k],wins[k]);
    else if(k===0){pierced(g,-BW/2,BW/2,0,BH,0,[[-DOOR.w/2,DOOR.w/2,0,2.72]]);const p=doorPiece();add(s,p.trim!,trim);add(s,p.leaf!,S('#3d5650'));add(s,p.iron!,S('#222222'));add(s,p.glass!,glass);}
    else if(k===1) W(.9,null,'plain');
    else if(k===2){const x=BW/2-.05,m=S('#4a5a5e');g.box(-BW/2,BW/2,2.75,BH,-.1,0,'b');const f=new Geo();f.box(-BW/2,-x+.06,0,2.75,-.1,.1);f.box(x-.06,BW/2,0,2.75,-.1,.1);f.box(-x,x,0,.55,-.1,.05);f.box(-x,x,2.35,2.75,-.1,.1);f.bar([[0,0],[.1,.05],[.12,.12],[0,.15]],-x,x,.1,2.7);f.box(-.03,.03,.55,2.35,-.1,.04);add(s,f.build(),m);add(s,new Geo().quad([-.5,0,0],[.5,0,0],[.5,1,0],[-.5,1,0]).build(),shop,0,.55,0,2*x-.12,1.8);}
    else pierced(g,-BW/2,BW/2,0,BH,0,[]);
    add(s,g.build(),wall);
    s.children.forEach(o=>{ if(!(o as any).isLight) o.position.x+=ox; }); sun.position.x+=ox; sun.target.position.set(ox,1.4,0); s.add(sun.target);
  }
  const draw=(em:boolean)=>{r.clear(); night.value=em?1.2:0; scenes.forEach((s,c)=>{const cam=new THREE.OrthographicCamera(-BW/2,BW/2,BH,0,.1,50);cam.position.set((c*37.7+3),0,20);s.background=new THREE.Color(em?0:1,em?0:1,em?0:1);
    s.children.forEach(o=>{if((o as any).isLight)o.visible=!em}); const row=Math.floor(c/4),k=c%4; const off=em&&(row===0||(row===2&&k<2)||(row===2&&k===3));
    if(off) s.children.forEach(o=>{o.userData.v=o.visible;o.visible=false});
    r.setViewport(k*CW,(2-row)*CH,CW,CH);r.setScissor(k*CW,(2-row)*CH,CW,CH);r.setScissorTest(true);r.clear();r.render(s,cam);
    if(off) s.children.forEach(o=>{o.visible=o.userData.v});}); return r.domElement.toDataURL('image/png')};
  return [draw(false),draw(true)];
};
