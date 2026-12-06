const check=(ok,msg)=>{if(!ok)throw Error(msg)};
export function randomSed(seed){
 check(Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff,'Invalid battle seed');
 return `[RandomMap]\nWidth=1\nHeight=1\nNumPlayers=2\nSeed=${seed&65535}\nMapType=1\nTheater=0\nVeraFair=yes\n`;
}
