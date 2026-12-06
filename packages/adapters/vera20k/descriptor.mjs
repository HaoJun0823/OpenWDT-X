import {isAbsolute} from 'node:path';
import {requireThat as check,shape,text,clone} from '../../core/model.mjs';
import {probeInstallation,prepareBattle,executePrepared,supportsRequest} from './index.mjs';
export function validateSettings(s){
 shape(s,['vera20kPath','ra2Path'],['gameSpeed','modMode']);
 for(const k of ['vera20kPath','ra2Path'])check(typeof s[k]==='string'&&(s[k]===''||text(s[k],2048)&&isAbsolute(s[k])),'Use absolute local paths');
 check(!Object.hasOwn(s,'gameSpeed')||[0,1,2,3,4,5,6,8].includes(s.gameSpeed),'Invalid game speed');
 check(!Object.hasOwn(s,'modMode')||['stock','scenario'].includes(s.modMode),'Invalid Mod mode');
 return clone(s)
}
export const veraAdapter=Object.freeze({
 id:'vera20k',label:'VERA20K',version:'0.4.5+',storageKey:'vera20k',
 defaults:{vera20kPath:'',ra2Path:'',gameSpeed:3,modMode:'stock'},
 fields:[
  {key:'vera20kPath',type:'path',label:{'zh-CN':'VERA20K 程序路径','en':'VERA20K executable path'}},
  {key:'ra2Path',type:'path',label:{'zh-CN':'红色警戒 II 零售资源目录','en':'Red Alert II retail data directory'}},
  {key:'gameSpeed',type:'select',default:3,label:{'zh-CN':'默认战术游戏速度','en':'Default tactical game speed'},options:[0,1,2,3,4,5,6,8]},
  {key:'modMode',type:'choice',default:'stock',label:{'zh-CN':'模组模式','en':'Mod mode'},options:[{value:'stock',label:{'zh-CN':'原版（兼容性基线）','en':'Stock (compatibility baseline)'}},{value:'scenario',label:{'zh-CN':'使用剧本 Mod','en':'Use scenario Mod'}}]}
 ],
 validateSettings,configured:s=>!!(s.vera20kPath&&s.ra2Path),supportsRequest,probe:probeInstallation,prepare:prepareBattle,execute:executePrepared
});
