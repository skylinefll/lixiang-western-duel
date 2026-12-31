import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createOnlineDB, onlineRPC } from '../scripts/online-db.mjs';
const rules={dodge:'dodge-barrage-v3',marksman:'marksman-v1',duel:'duo-casual-v1'};
test('global leaderboard SQL: ownership, score checks, deduplication, ranking and permissions',async t=>{
 const db=await createOnlineDB(); t.after(()=>db.close());
 const a=randomUUID(),b=randomUUID(); await db.query('insert into auth.users values($1),($2)',[a,b]);
 const rpc=(u,n,args)=>onlineRPC(db,u,n,args);
 const profiles=(u,ps)=>rpc(u,'profiles',{p_players:ps});
 const player=(id,name='同名牛仔')=>({local_id:id,name,avatar:'sheep'});
 const start=(u,mode='dodge',ids=['p-a'],request=randomUUID())=>rpc(u,'start',{p_mode:mode,p_local_ids:ids,p_request_id:request,p_ruleset:rules[mode]});
 const board=(u,mode='dodge',page=0,id='p-a')=>rpc(u,'board',{p_mode:mode,p_page:page,p_local_id:id,p_ruleset:rules[mode]});
 const age=id=>db.query(`update western_private.sessions set started_at=clock_timestamp()-interval '120 seconds' where id=$1`,[id]);
 const finish=(u,id,result)=>rpc(u,'finish',{p_session:id,p_result:result});
 const result={mode:'dodge',ruleset:rules.dodge,reason:'hit',score:100,seconds:10,dodged:10,nearMisses:0,bestCombo:5,accuracy:0,waves:4};
 await t.test('authentication and profiles',async()=>{
  await assert.rejects(profiles(null,[player('p-a')]));
  await assert.rejects(profiles(a,[player('p-a','<script>')]));
  await profiles(a,[player('p-a'),player('p-c','朋友')]); await profiles(b,[player('p-a')]);
  await assert.rejects(start(b,'duel',['p-a','p-c']));
  await assert.rejects(rpc(a,'start',{p_mode:'dodge',p_local_ids:['p-a'],p_request_id:randomUUID(),p_ruleset:null}));
 });
 let ticket;
 await t.test('one owned session produces one validated best',async()=>{
  const req=randomUUID(); ticket=(await start(a,'dodge',['p-a'],req)).id;
  assert.equal((await start(a,'dodge',['p-a'],req)).id,ticket);
  await assert.rejects(start(a,'marksman',['p-a'],req));
  await assert.rejects(finish(b,ticket,result));
  await assert.rejects(finish(a,ticket,result)); // wall clock too short
  await age(ticket);
  await assert.rejects(finish(a,ticket,{...result,score:999999}));
  await assert.rejects(finish(a,ticket,{...result,nearMisses:11}));
  const accepted=await finish(a,ticket,result); assert.equal(accepted.improved,true);
  assert.deepEqual(await Promise.all([finish(a,ticket,result),finish(a,ticket,result)]),[accepted,accepted]);
  await assert.rejects(finish(a,ticket,{...result,score:101}));
  const view=await board(a); assert.equal(view.rows.length,1); assert.equal(view.self.plays,1); assert.equal(view.self.rank,1);
  assert.equal(JSON.stringify(view).includes(a),false,'no auth owner exposed');
 });
 await t.test('same nickname is separate; rename keeps cloud identity',async()=>{
  const id=(await start(b)).id; await age(id); await finish(b,id,{...result,score:110});
  const view=await board(a); assert.equal(view.rows.length,2); assert.equal(view.self.rank,2); const pid=view.self.profile_id;
  await profiles(a,[player('p-a','新的名字')]); const renamed=await board(a); assert.equal(renamed.self.profile_id,pid); assert.equal(renamed.self.name,'新的名字');
 });
 await t.test('marksman validates shots, accuracy, spawn rate',async()=>{
  const id=(await start(a,'marksman')).id; await age(id);
  const bottle={mode:'marksman',reason:'missed',score:100,seconds:20,broken:10,shots:20,bestCombo:3,accuracy:50};
  await assert.rejects(finish(a,id,{...bottle,accuracy:100}));
  await assert.rejects(finish(a,id,{...bottle,shots:1}));
  await finish(a,id,bottle); assert.equal((await board(a,'marksman')).self.accuracy,50);
 });
 await t.test('duel updates both players once and rejects malformed winners',async()=>{
  const id=(await start(a,'duel',['p-a','p-c'])).id; await age(id);
  await assert.rejects(finish(a,id,{winner:0,score:[null,null]}));
  await assert.rejects(finish(a,id,{winner:0,score:['2','0']}));
  await assert.rejects(finish(a,id,{winner:2,score:[2,0]}));
  await finish(a,id,{winner:0,score:[2,1]}); await finish(a,id,{winner:0,score:[2,1]});
  const view=await board(a,'duel'); assert.equal(view.rows[0].wins,1); assert.equal(view.rows[1].losses,1); assert.equal(view.rows[0].plays,1);
  for(let j=1;j<20;j++){const run=(await start(a,'duel',['p-c','p-a'])).id;await age(run);await finish(a,run,{winner:1,score:[0,2]});}
  const capped=(await start(a,'duel',['p-a','p-c'])).id;await age(capped);
  await assert.rejects(finish(a,capped,{winner:0,score:[2,0]}));
 });
 await t.test('direct table access and anonymous function use are denied',async()=>{
  await assert.rejects(onlineRPC(db,null,'board',{p_mode:'dodge',p_page:0,p_local_id:null,p_ruleset:rules.dodge}));
  await assert.rejects(db.transaction(async tx=>{await tx.exec('set local role authenticated'); await tx.exec('select * from western_private.profiles');}));
  await assert.rejects(db.transaction(async tx=>{await tx.exec('set local role authenticated'); await tx.exec("update western_private.standings set score=999999");}));
 });
 await t.test('zero scores do not occupy the board; expired and malformed results are rejected',async()=>{
  const id=(await start(a,'marksman',['p-c'])).id;await age(id);
  await assert.rejects(finish(a,id,{mode:'marksman',reason:'quit',score:0,seconds:0,broken:null,shots:0,bestCombo:0,accuracy:0}));
  const zero=await finish(a,id,{mode:'marksman',reason:'quit',score:0,seconds:0,broken:0,shots:0,bestCombo:0,accuracy:0});
  assert.equal(zero.ranked,false);assert.equal(zero.improved,false);assert.equal((await board(a,'marksman',0,'p-c')).self,null);
  const expired=(await start(a)).id;await db.query(`update western_private.sessions set started_at=clock_timestamp()-interval '25 hours' where id=$1`,[expired]);
  await assert.rejects(finish(a,expired,result));
 });
 await t.test('start rate limit and profile limit are enforced',async()=>{
  for(let i=2;i<20;i++) await profiles(b,[player('p-'+i,'名字'+i)]);
  await profiles(b,[player('p-20','最后一位')]);
  await assert.rejects(profiles(b,[player('p-21')]));
  for(let i=0;i<12;i++) await start(b);
  await assert.rejects(start(b),e=>e.code==='P0429');
 });
 await t.test('top100 pagination and personal rank outside top100',async()=>{
  // Fixtures are inserted as DB owner; these are never submitted through the game.
  for(let i=0;i<105;i++) {
   const u=randomUUID(); await db.query('insert into auth.users values($1)',[u]);
   const p=await profiles(u,[player('p-fixture','测试'+i)]);
   await db.query(`insert into western_private.standings(profile_id,mode,ruleset,score,seconds,plays) values($1,'dodge',$2,$3,100,1)`,[p[0].id,rules.dodge,1000+i]);
  }
  const view=await board(a); assert.equal(view.total,107); assert.equal(view.pages,50); assert.equal(view.self.rank,107);
  const last=await board(a,'dodge',49); assert.deepEqual(last.rows.map(x=>x.rank),[99,100]);
  await assert.rejects(board(a,'dodge',50));
 });
});
