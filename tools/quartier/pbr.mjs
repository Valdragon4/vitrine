// Matières de la ville (Poly Haven, CC0) : KTX2 ETC1S en haute, JPEG en basse.
// SRC=<dossier des .jpg 1k : <id>_{Diffuse,nor_gl,arm}_1k.jpg> node tools/quartier/pbr.mjs [surface…]
// Dépendances : ktx2-encoder, sharp. Les KTX2 sont retournés verticalement (UV de three).
import { encodeToKTX2 } from 'ktx2-encoder'; import sharp from 'sharp'; import fs from 'fs';
const L={
  "plaster": "white_stucco_02",
  "brick": "red_brick",
  "tiles": "clay_roof_tiles_03",
  "slate": "roof_slates_03",
  "zinc": "plastered_wall_04",
  "asphalt": "asphalt_04",
  "pavement": "stone_pavers",
  "cobbles": "cobblestone_floor_08",
  "grass": "forrest_ground_01",
  "stone": "white_sandstone_blocks_02",
  "concrete": "concrete_floor_02",
  "wood": "wood_cabinet_worn_long"
};
const SRC=process.env.SRC||'/tmp/polyhaven', OUT='public/quartier/pbr/';
const imageDecoder=async(b)=>{const {data,info}=await sharp(Buffer.from(b)).ensureAlpha().raw().toBuffer({resolveWithObject:true});return{data:new Uint8Array(data),width:info.width,height:info.height}};
const K={diff:'Diffuse',nor:'nor_gl',arm:'arm'};
const only=process.argv.slice(2);
for(const [s,id] of Object.entries(L)){ if(only.length&&!only.includes(s))continue; for(const [k,ph] of Object.entries(K)){
  const src=`${SRC}/${id}_${ph}_1k.jpg`; if(!fs.existsSync(src)){console.log('absent',src);continue}
  const w=k==='diff'?1024:512; const png=await sharp(src).resize(w,s==='wood'?w/2:w).flip().png().toBuffer();
  const o=await encodeToKTX2(png,{isUASTC:false,qualityLevel:k==='diff'?160:220,compressionLevel:1,generateMipmap:true,isNormalMap:k==='nor',isPerceptual:k==='diff',isSetKTX2SRGBTransferFunc:k==='diff',imageDecoder});
  fs.writeFileSync(`${OUT}${s}_${k}.ktx2`,o); await sharp(src).resize(w/2,s==='wood'?w/4:w/2).jpeg({quality:k==='diff'?80:82}).toFile(`${OUT}basse/${s}_${k}.jpg`);
  if(k==='diff'){const {data}=await sharp(src).resize(256,256).raw().toBuffer({resolveWithObject:true});let m=0;const lin=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4};for(let i=0;i<data.length;i+=3)m+=.2126*lin(data[i])+.7152*lin(data[i+1])+.0722*lin(data[i+2]);console.log(s,'mean',(m/(data.length/3)).toFixed(4))}
  console.log(s,k,(o.length/1024|0)+'K');}}
