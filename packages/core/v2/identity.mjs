import {paletteColor,EMBLEMS,validParts,callsignText} from '../identity-catalog.mjs';
export {validParts,callsignText};
const keys=(v,ks)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
// Uploaded pictures are re-encoded in the browser. Server also bounds format,
// bytes and decoded dimensions; do not accept SVG/HTML or an arbitrary path.
export function validEmblem(v){
 if(!v||typeof v!=='object')return false;
 if(v.kind==='preset')return keys(v,['kind','id'])&&EMBLEMS.some(x=>x.id===v.id);
 if(v.kind!=='png'||!keys(v,['kind','data'])||typeof v.data!=='string'||v.data.length>45000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(v.data))return false;
 try{
  const encoded=v.data.slice(22),b=Buffer.from(encoded,'base64');
  return b.toString('base64')===encoded&&b.length>=45&&b.length<=32768&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.readUInt32BE(8)===13&&b.toString('ascii',12,16)==='IHDR'&&b.readUInt32BE(16)>0&&b.readUInt32BE(16)<=128&&b.readUInt32BE(20)>0&&b.readUInt32BE(20)<=128&&b.subarray(-12).equals(Buffer.from([0,0,0,0,73,69,78,68,174,66,96,130]));
 }catch{return false}
}
export const validIdentity=v=>keys(v,['colorId','emblem'])&&!!paletteColor(v.colorId)&&validEmblem(v.emblem);
