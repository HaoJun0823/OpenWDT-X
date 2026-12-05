// Public, immutable visual and callsign catalog. Stable IDs survive locale changes.
const entries=rows=>Object.freeze(rows.map(([id,zh,en,hex])=>Object.freeze({id,'zh-CN':zh,en,...(hex?{hex}:{})})));
export const PALETTE=entries([
 ['azure','海蓝','Azure','#467da9'],['steel','钢蓝','Steel blue','#58778f'],['teal','青绿','Teal','#3e8b85'],['jade','翡翠','Jade','#528a67'],
 ['olive','橄榄','Olive','#818750'],['gold','琥珀','Amber','#bd9854'],['copper','铜橙','Copper','#b87953'],['crimson','绯红','Crimson','#ae5658'],
 ['burgundy','酒红','Burgundy','#874959'],['violet','紫罗兰','Violet','#8066ab'],['indigo','靛蓝','Indigo','#686ca9'],['silver','银灰','Silver','#a0a9af'],
 ['sand','沙色','Sand','#b6a785'],['ice','冰蓝','Ice blue','#86b8c1'],['moss','苔绿','Moss','#687e60'],['rose','蔷薇','Rose','#bb8195']
]);
export const WORD_A=entries([
 ['black','黑','Black'],['white','白','White'],['red','赤','Red'],['blue','蓝','Blue'],['silver','银','Silver'],['gold','金','Golden'],
 ['violet','紫','Violet'],['green','翠','Jade'],['azure','苍','Azure'],['iron','铁','Iron'],['amber','琥珀','Amber'],['grey','灰','Grey'],
 ['frost','霜','Frost'],['dawn','晨','Dawn'],['night','夜','Night'],['silent','静','Silent'],['scarlet','绯','Scarlet'],['copper','铜','Copper']
]);
export const WORD_B=entries([
 ['pine','松','Pine'],['cedar','杉','Cedar'],['oak','橡','Oak'],['bamboo','竹','Bamboo'],['lotus','莲','Lotus'],['iris','鸢尾','Iris'],
 ['rose','蔷薇','Rose'],['orchid','兰','Orchid'],['willow','柳','Willow'],['fern','蕨','Fern'],['maple','枫','Maple'],['thorn','荆棘','Thorn'],
 ['falcon','隼','Falcon'],['crab','蟹','Crab'],['wolf','狼','Wolf'],['raven','鸦','Raven'],['mantis','螳螂','Mantis'],['fox','狐','Fox'],
 ['star','星','Star'],['signal','信号','Signal'],['comet','彗星','Comet'],['anchor','锚','Anchor'],['viper','蛇','Viper'],['bear','熊','Bear']
]);
export const EMBLEMS=entries([['shield','盾徽','Shield'],['star','星徽','Star'],['wing','双翼','Wings'],['eye','洞察','Eye'],['orbit','轨道','Orbit'],['spire','尖塔','Spire'],['leaf','枝叶','Leaves'],['compass','罗盘','Compass'],['wave','波纹','Waves'],['chevron','先锋','Chevron'],['sun','日轮','Sun'],['crown','冠冕','Crown']]);
export const validParts=p=>p!==null&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).length===2&&WORD_A.some(x=>x.id===p.a)&&WORD_B.some(x=>x.id===p.b);
export function callsignText(p,locale='en'){
 if(!validParts(p))return null;
 const a=WORD_A.find(x=>x.id===p.a),b=WORD_B.find(x=>x.id===p.b);
 return locale==='zh-CN'?a['zh-CN']+b['zh-CN']:a.en+' '+b.en
}
export const paletteColor=id=>PALETTE.find(x=>x.id===id)?.hex;
export const isPaletteHex=color=>typeof color==='string'&&PALETTE.some(x=>x.hex.toLowerCase()===color.toLowerCase());
