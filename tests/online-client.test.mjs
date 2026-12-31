import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { OnlineLeaderboard, ONLINE_RULES } from '../src/online.mjs';
import { createOnlineDB, onlineRPC } from '../scripts/online-db.mjs';
const config={url:'https://test.invalid',publishableKey:'sb_publishable_test'};
const memory=()=>{const data=new Map();return {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}};
test('client + actual SQL: two guests, offline queue, reload, ownership and auth refresh',async t=>{
 const db=await createOnlineDB();t.after(()=>db.close());
 const tokens=new Map(),refresh=new Map(); let available=true,finishFailure=false,signups=0,time=Date.now();
 const fetcher=async function(url,options){
  assert.equal(this,undefined,'browser fetch must be called without an instance receiver');
  if(!available)throw Error('offline');
  const path=new URL(url).pathname,body=JSON.parse(options.body);let data,status=200;
  if(finishFailure && path.endsWith('western_finish')) return {ok:false,status:502,json:async()=>({message:'Bad gateway'})};
  try {
   if(path==='/auth/v1/signup'){
    signups++;const id=randomUUID(),token=randomUUID(),rt=randomUUID();await db.query('insert into auth.users values($1)',[id]);tokens.set(token,id);refresh.set(rt,{id,rt});data={access_token:token,refresh_token:rt,expires_in:120,user:{id}};
   }else if(path==='/auth/v1/token'){
    const v=refresh.get(body.refresh_token);if(!v)throw Error('bad refresh');const token=randomUUID();tokens.set(token,v.id);data={access_token:token,refresh_token:v.rt,expires_in:120,user:{id:v.id}};
   }else{
    const owner=tokens.get(options.headers.Authorization?.replace('Bearer ',''));if(!owner)throw Error('missing auth');
    data=await onlineRPC(db,owner,path.split('western_')[1],body);
   }
  }catch(e){status=400;data={code:e.code||'400',message:e.message};}
  return {ok:status===200,status,json:async()=>data};
 };
 const store=memory(),events=[];
 let a=new OnlineLeaderboard({config,fetcher,storage:store,now:()=>time,onChange:e=>events.push(e)});
 const b=new OnlineLeaderboard({config,fetcher,storage:memory(),now:()=>time});
 const p={id:'p-same',name:'同名玩家',avatar:'hero'};
 const result={mode:'marksman',reason:'quit',score:10,seconds:1,broken:1,shots:1,bestCombo:1,accuracy:100};
 const run=a.begin('marksman',[p]);assert.ok(await run.promise);
 available=false;await a.finish(run,result);assert.equal(a.pending.length,1);assert.equal(a.status,'pending');
 a=new OnlineLeaderboard({config,fetcher,storage:store,now:()=>time});available=true;await a.flush();assert.equal(a.pending.length,0);assert.equal(a.status,'submitted');
 const view=await a.board('marksman',0,p);assert.equal(view.self.score,10);assert.equal(view.self.plays,1);
 const run2=b.begin('marksman',[p]);await run2.promise;await b.finish(run2,result);
 assert.equal((await a.board('marksman',0,p)).total,2);
 assert.notEqual(a.session.user.id,b.session.user.id);assert.equal(signups,2);
 time+=130000;await a.board('marksman',0,p);assert.equal(signups,2,'refresh preserves guest');
 const restored=a.begin('marksman',[p],run.id);await a.finish(restored,result);assert.equal((await a.board('marksman',0,p)).self.plays,1,'replay is idempotent');
 const bad=a.begin('marksman',[p],run2.id);await a.finish(bad,result);assert.equal(a.status,'rejected','another owner ticket is rejected');
 const queued1=a.begin('marksman',[p]),queued2=a.begin('marksman',[p]);await Promise.all([queued1.promise,queued2.promise]);
 finishFailure=true;await Promise.all([a.finish(queued1,result),a.finish(queued2,result)]);
 assert.equal(a.pending.length,2);assert.equal(a.status,'pending');
 finishFailure=false;await a.flush();assert.equal(a.pending.length,0);assert.equal((await a.board('marksman',0,p)).self.plays,3);
 assert.ok(events.some(e=>e.id===run.id && e.status==='pending'));
});
test('unconfigured/offline starts never backfill historical or unqualified scores',async()=>{
 const a=new OnlineLeaderboard({config:{url:'',publishableKey:''},storage:memory()});
 const run=a.begin('dodge',[]);await a.finish(run,{score:999});assert.equal(a.pending.length,0);assert.equal(a.status,'unconfigured');
 const b=new OnlineLeaderboard({config,storage:memory(),fetcher:async()=>{throw Error('offline')}});
 await b.finish(b.begin('dodge',[{id:'p-x',name:'X',avatar:'hero'}]),{score:999});assert.equal(b.pending.length,0);assert.equal(b.status,'unranked');
 assert.equal(ONLINE_RULES.dodge,'dodge-barrage-v3');
});
