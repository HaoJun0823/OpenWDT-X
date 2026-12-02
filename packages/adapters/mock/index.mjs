import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const exec=promisify(execFile);
export const mockAdapter={
  id:'mock', capabilities:()=>({outcomes:['win','loss','draw'],objectives:['victory'],trustClass:'mock-local'}),
  async execute(battle,outcome){
    if(battle.adapterId!=='mock'||!['win','loss','draw'].includes(outcome))throw new Error('Unsupported mock request');
    const {stdout}=await exec(process.execPath,[fileURLToPath(new URL('./runner.mjs',import.meta.url)),'--battle-id',battle.id,'--seed',String(battle.seed),'--outcome',outcome],{timeout:5000,maxBuffer:8192,windowsHide:true,shell:false});
    const result=JSON.parse(stdout.trim());
    if(result.battleId!==battle.id||result.outcome!==outcome||result.trustClass!=='mock-local')throw new Error('Invalid adapter output');
    return result;
  }
};
