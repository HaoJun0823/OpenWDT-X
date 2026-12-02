// Development-only external process. This is not a real game or a trusted public result source.
const argv=process.argv.slice(2);
const args=Object.fromEntries(Array.from({length:argv.length/2},(_,i)=>[argv[i*2],argv[i*2+1]]));
if(!/^[0-9a-f-]{36}$/.test(args['--battle-id']??'')||!['win','loss','draw'].includes(args['--outcome'])||!/^\d+$/.test(args['--seed']??'')){
  console.error('Invalid mock parameters');process.exitCode=2;
}else{
  await new Promise(resolve=>setTimeout(resolve,180));
  process.stdout.write(JSON.stringify({battleId:args['--battle-id'],outcome:args['--outcome'],trustClass:'mock-local'})+'\n');
}
