import {Chess} from 'chess.js';
import fs from 'fs';
import {analyse,quit} from './an.mjs';
import {BRANCH,HINT,MAXPLY,END} from './lines.mjs';
const base=['e4','e5','Nf3','Nc6','d4'];
const key=p=>p.join(' ');
async function expand(path){
  const c=new Chess(); for(const s of path.slice(0,-1)) c.move(s);
  const before=c.fen(); const m=c.move(path.at(-1));
  const a=await analyse(before);
  const best=a.list[0];
  const mine=a.list.find(x=>x.san===m.san);
  const dbi=a.db.findIndex(x=>x.san===m.san);
  const node={san:m.san,uci:m.from+m.to+(m.promotion||''),fen:c.fen(),before,src:a.src,depth:a.depth,
    rank:mine?a.list.indexOf(mine)+1:null, loss:mine?best.score-mine.score:null, best:best.san,
    alts:a.list.map(x=>[x.san,x.score]), db:a.db.slice(0,5).map(x=>[x.san,x.score]), dbRank:dbi<0?null:dbi+1,
    dbLoss:dbi<0?null:a.db[0].score-a.db[dbi].score, children:[]};
  const k=key(path.slice(base.length));
  if(c.isGameOver()||END.has(k)) return node;
  const forced=BRANCH[k];
  if(!forced && path.length>=MAXPLY && path.length%2===1) return node;
  if(path.length>=MAXPLY+6 && !forced) return node;
  if(forced){ for(const s of forced){ node.children.push(await expand([...path,s])); } return node; }
  const n=await analyse(c.fen()); const white=c.turn()==='w';
  let pick=n.list[0].san;
  const h=HINT[k];
  if(h){const x=n.list.find(y=>y.san===h); const d=n.db.find(y=>y.san===h);
    const ok = x ? n.list[0].score-x.score<=(white?10:20) : d && n.db[0].score-d.score<=(white?5:15);
    if(ok) pick=h; else console.log('HINT rejected',k,'->',h,'best',pick,JSON.stringify(n.list.map(y=>[y.san,y.score])),JSON.stringify(n.db.slice(0,4)));}
  node.children.push(await expand([...path,pick]));
  return node;
}
function print(n,path){ const p=[...path,n.san]; if(!n.children.length){console.log(key(p.slice(base.length)),'| eval',n.alts.find(a=>a[0]===n.san)?.[1]);return;} n.children.forEach(ch=>print(ch,p)); }
function audit(n,path){ const p=[...path,n.san];
  if(p.length%2===1 && (n.rank!==1) && (n.loss===null||n.loss>0)) console.log('AUDIT',key(p),'rank',n.rank,'loss',n.loss,'best',n.best,n.src,'db',n.dbRank,n.dbLoss,JSON.stringify(n.alts.slice(0,4)),JSON.stringify(n.db.slice(0,4)));
  n.children.forEach(ch=>audit(ch,p)); }
// trunk
let root={children:[]},cur=root;
const full=await expand(base);
let trunk=full;
const pre=[]; for(let i=1;i<base.length;i++){ const sub=base.slice(0,i);
  const c=new Chess(); for(const s of sub.slice(0,-1)) c.move(s); const before=c.fen(); const m=c.move(sub.at(-1)); const a=await analyse(before);
  const mine=a.list.find(x=>x.san===m.san), dbi=a.db.findIndex(x=>x.san===m.san);
  pre.push({san:m.san,uci:m.from+m.to,fen:c.fen(),before,src:a.src,depth:a.depth,rank:mine?a.list.indexOf(mine)+1:null,loss:mine?a.list[0].score-mine.score:null,best:a.list[0].san,alts:a.list.map(x=>[x.san,x.score]),db:a.db.slice(0,5).map(x=>[x.san,x.score]),dbRank:dbi<0?null:dbi+1,dbLoss:dbi<0?null:a.db[0].score-a.db[dbi].score,children:[]});
}
for(let i=0;i<pre.length-1;i++) pre[i].children=[pre[i+1]]; pre.at(-1).children=[full];
fs.writeFileSync('tree.json',JSON.stringify(pre[0]));
print(pre[0],[]); audit(pre[0],[]); quit(); process.exit(0);
