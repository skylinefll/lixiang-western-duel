// Loopback-only Supabase-compatible test service. NOT a production auth server.
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile, stat, mkdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOnlineDB, onlineRPC } from './online-db.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)), port=Number(process.env.WESTERN_ONLINE_PORT || 4196);
await mkdir(resolve(root,'artifacts/online-dev-data'),{recursive:true});
const db=await createOnlineDB(resolve(root,'artifacts/online-dev-data'));
await db.exec('create table if not exists auth.dev_tokens(access text primary key,refresh text unique not null,owner uuid not null references auth.users(id))');
const types={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.mp3':'audio/mpeg','.wav':'audio/wav'};
const server=http.createServer(async(req,res)=>{
 const json=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  if(req.method==='POST'){
   let body=''; for await(const chunk of req){body+=chunk;if(body.length>16384){json(413,{code:'413'});return;}}
   const args=JSON.parse(body || '{}');
   if(path==='/auth/v1/signup'){
    const owner=randomUUID(),access=randomUUID(),refresh=randomUUID();
    await db.query('insert into auth.users values($1)',[owner]); await db.query('insert into auth.dev_tokens values($1,$2,$3)',[access,refresh,owner]);
    json(200,{access_token:access,refresh_token:refresh,expires_in:3600,user:{id:owner}});return;
   }
   if(path==='/auth/v1/token'){
    const {rows}=await db.query('select * from auth.dev_tokens where refresh=$1',[args.refresh_token]); const token=rows[0];
    if(!token){json(400,{code:'refresh_token_not_found'});return;}
    json(200,{access_token:token.access,refresh_token:token.refresh,expires_in:3600,user:{id:token.owner}});return;
   }
   const name=path.match(/^\/rest\/v1\/rpc\/western_(profiles|start|finish|board)$/)?.[1];
   if(!name){json(404,{code:'404'});return;}
   const bearer=(req.headers.authorization || '').replace(/^Bearer /,'');
   const {rows}=await db.query('select owner from auth.dev_tokens where access=$1',[bearer]);
   if(!rows.length){json(401,{code:'401'});return;}
   json(200,await onlineRPC(db,rows[0].owner,name,args));return;
  }
  if(path==='/src/online-config.mjs'){
   res.writeHead(200,{'Content-Type':types['.mjs'],'Cache-Control':'no-store'});
   res.end(`export const ONLINE_CONFIG={url:'http://127.0.0.1:${port}',publishableKey:'local-development-only'};`);return;
  }
  const file=resolve(root,'.'+(path==='/'?'/index.html':decodeURIComponent(path)));
  if(!file.startsWith(root.endsWith(sep)?root:root+sep)||!(await stat(file)).isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(await readFile(file));
 }catch(e){json(e.code==='P0429'?429:400,{code:e.code||'400',message:e.message});}
});
server.listen(port,'127.0.0.1',()=>console.log(`Local leaderboard test: http://127.0.0.1:${port} (not production)`));
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close(async()=>{await db.close();process.exit(0);}));
