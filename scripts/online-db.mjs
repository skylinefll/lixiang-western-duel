// Development/test dependency lives outside the distributable game.
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
export const migrationURL = new URL('../supabase/migrations/202612300001_global_boards.sql', import.meta.url);
export async function createOnlineDB(path) {
  const db = new PGlite(path);
  await db.exec(`create schema if not exists auth;
    do $$ begin create role anon; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
    create table if not exists auth.users(id uuid primary key);
    create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated,anon;
    grant execute on function auth.uid() to authenticated,anon;`);
  await db.exec(await readFile(migrationURL,'utf8'));
  return db;
}
export async function onlineRPC(db,owner,name,args) {
  const signatures = { profiles: ['p_players'], start: ['p_mode','p_local_ids','p_request_id','p_ruleset'], finish:['p_session','p_result'], board:['p_mode','p_page','p_local_id','p_ruleset'] };
  const keys = signatures[name]; if (!keys) throw new Error('Unknown RPC');
  return db.transaction(async tx => {
    await tx.exec(`set local role ${owner ? 'authenticated' : 'anon'}`);
    await tx.query(`select set_config('request.jwt.claim.sub',$1,true)`,[owner || '']);
    const result = await tx.query(`select public.western_${name}(${keys.map((_,i)=>'$'+(i+1)).join(',')}) as result`,keys.map(k => args[k]));
    return result.rows[0].result;
  });
}
