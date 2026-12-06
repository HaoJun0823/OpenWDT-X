const check=(ok,msg)=>{if(!ok)throw Error(msg)};
export function randomSed(seed,players=2){
 check(Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff,'Invalid battle seed');
 check([2,3].includes(players),'Unsupported player count');
 return `[RandomMap]\nWidth=1\nHeight=1\nNumPlayers=${players}\nSeed=${seed&65535}\nMapType=1\nTheater=0\nVeraFair=yes\n`;
}
