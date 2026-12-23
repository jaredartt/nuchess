import {Chess} from 'chess.js';
import fs from 'fs';
import {spawn} from 'child_process';
const CF='cache.json';
export const cache=fs.existsSync(CF)?JSON.parse(fs.readFileSync(CF)):{};
const save=()=>fs.writeFileSync(CF,JSON.stringify(cache));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function cloud(fen){
  const k='c|'+fen; if(k in cache) return cache[k];
  for(let i=0;i<4;i++){
    await sleep(700);
    const r=await fetch(`https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=5`);
    if(r.status===429){console.error('429 wait');await sleep(65000);continue;}
    cache[k]=r.ok?await r.json():null; save(); return cache[k];
  }
  return null;
}
export async function cdb(fen){
  const k='d|'+fen; if(k in cache) return cache[k];
  await sleep(300);
  const t=await (await fetch('https://www.chessdb.cn/cdb.php?action=queryall&board='+encodeURIComponent(fen))).text();
  const out=t.startsWith('move:')?t.replace(/\0/g,'').split('|').slice(0,8).map(s=>{const o=Object.fromEntries(s.split(',').map(x=>x.split(':')));return {uci:o.move,score:+o.score}}):null;
  cache[k]=out; save(); return out;
}
let sf,buf='',waiter=null;
function engine(){
  if(sf) return; sf=spawn(process.env.STOCKFISH||'stockfish');
  sf.stdout.on('data',d=>{buf+=d; if(waiter&&waiter.re.test(buf)){const w=waiter;waiter=null;w.res(buf);buf='';}});
  sf.stdin.write('uci\nsetoption name Threads value 12\nsetoption name Hash value 2048\nsetoption name MultiPV value 5\n');
}
export async function local(fen,depth=25){
  if(cache['s28|'+fen]) return cache['s28|'+fen];
  const k=`s${depth}|`+fen; if(k in cache) return cache[k];
  console.log('sf',depth,fen);
  engine(); buf='';
  const out=await new Promise(res=>{waiter={re:/bestmove .*\n/,res}; sf.stdin.write(`position fen ${fen}\ngo depth ${depth}\n`);});
  const pv={};
  for(const l of out.split('\n')){const m=l.match(/^info depth (\d+) .*multipv (\d+) score (cp|mate) (-?\d+)(?! (?:lower|upper)bound).* pv (.+)/); if(m) pv[m[2]]={depth:+m[1],[m[3]]:+m[4],moves:m[5].trim()};}
  const stm=fen.split(' ')[1]==='w'?1:-1;
  const pvs=Object.keys(pv).sort((a,b)=>a-b).map(i=>{const p=pv[i];const o={moves:p.moves}; if('cp'in p)o.cp=p.cp*stm; else o.mate=p.mate*stm; return o;});
  cache[k]={depth,pvs,local:true}; save(); return cache[k];
}
export function quit(){ if(sf){sf.stdin.write('quit\n'); sf.kill();} }
export const toSan=(fen,uci)=>{const c=new Chess(fen);
  const fix={e1h1:'e1g1',e1a1:'e1c1',e8h8:'e8g8',e8a8:'e8c8'}; let u=uci;
  if(fix[u]&&c.get(u.slice(0,2))?.type==='k') u=fix[u];
  try{return c.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]});}catch{return null}};
// ranked list, scores from side-to-move perspective (centipawns)
export async function analyse(fen){
  let e=await cloud(fen), src='lichess';
  if(!e||e.depth<30||(e.pvs.length<2&&new Chess(fen).moves().length>1)){ e=await local(fen); src='stockfish'; }
  const stm=fen.split(' ')[1]==='w'?1:-1;
  const list=e.pvs.map(p=>{const m=toSan(fen,p.moves.split(' ')[0]);return {san:m.san,uci:m.from+m.to+(m.promotion||''),score:stm*(p.cp??(p.mate>0?10000-p.mate:-10000-p.mate)),mate:p.mate}});
  const d=await cdb(fen);
  const db=(d||[]).map(x=>{const m=toSan(fen,x.uci);return m&&{san:m.san,score:x.score}}).filter(Boolean);
  return {src,depth:e.depth,list,db};
}
