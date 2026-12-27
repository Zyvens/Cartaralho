'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
process.env.DATABASE_URL ||= 'postgresql://unused:unused@localhost/unused';
function response(){
 const r={statusCode:200,body:null,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;},end(v){this.body=JSON.parse(v);}};
 return r;
}
const routes=['game/play','game/pick-winner','game/next-round','rooms/heartbeat','rooms/leave','rooms/end'];
test('mutating gameplay and rooms routes reject requests without authentication before database access',async()=>{
 for(const name of routes){
  const handler=require('../api/'+name),res=response();
  await handler({method:'POST',headers:{},body:{code:'TEST',playerId:'other',expectedRoundNumber:1}},res);
  assert.equal(res.statusCode,401,name);
 }
});
test('authenticated users cannot act as someone else by supplying playerId',async()=>{
 const store=require('../lib/roomStore'),original=store.loadRoom;
 store.loadRoom=async()=>({code:'TEST',creatorId:'other',players:new Map([['other',{active:true,connected:true}]])});
 try{
  for(const name of routes){
   const handler=require('../api/'+name),res=response();
   await handler({method:'POST',headers:{},authUser:{id:'actual'},body:{code:'TEST',playerId:'other',expectedRoundNumber:1}},res);
   assert.equal(res.statusCode,403,name);
  }
 }finally{store.loadRoom=original;}
});
test('new round cannot advance before the server result window even for a member',async()=>{
 const store=require('../lib/roomStore'),original=store.loadRoom;
 const members=new Map(['actual','second','third'].map(id=>[id,{active:true,connected:true}]));
 const {GAME_STATES}=require('../lib/constants');
 store.loadRoom=async()=>({code:'TEST',state:GAME_STATES.RESULTADO_RODADA,players:members,currentRound:{number:1,resultReadyAt:Date.now()+5000}});
 try{
  const res=response();await require('../api/game/next-round')({method:'POST',headers:{},authUser:{id:'actual'},body:{code:'TEST',expectedRoundNumber:1}},res);
  assert.equal(res.statusCode,200);assert.ok(res.body.retryAfterMs>0);
 }finally{store.loadRoom=original;}
});
function authVM(){
 const storage=new Map([['cartaralho_auth_token','session']]);const ctx=vm.createContext({localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},setTimeout:fn=>{fn();return 0;},Toast:{warning(){}}});
 vm.runInContext(read('public/js/auth.js')+';globalThis.auth=AuthClient;',ctx);
 return {auth:ctx.auth,storage};
}
test('temporary network errors do not remove the saved session, and the next restore succeeds',async()=>{
 const {auth,storage}=authVM();let tries=0;
 auth.request=async()=>{tries++;throw Object.assign(Error('network'),{status:503});};
 assert.equal(await auth.restore(),null);assert.equal(tries,3);assert.equal(storage.get('cartaralho_auth_token'),'session');
 auth.request=async()=>({user:{id:88}});assert.equal((await auth.restore()).id,88);
});
test('401 clears invalid session without retry',async()=>{
 const {auth,storage}=authVM();let tries=0;
 auth.request=async()=>{tries++;throw Object.assign(Error('expired'),{status:401});};
 assert.equal(await auth.restore(),null);assert.equal(tries,1);assert.equal(storage.has('cartaralho_auth_token'),false);
});
test('PWA manifest, icons, native standalone display and install metadata are valid',()=>{
 const m=JSON.parse(read('public/manifest.webmanifest'));assert.equal(m.display,'standalone');assert.equal(m.start_url,'/');assert.equal(m.scope,'/');
 for(const icon of m.icons){
  const png=fs.readFileSync(path.join(root,'public',icon.src));const [w,h]=icon.sizes.split('x').map(Number);
  assert.equal(png.readUInt32BE(16),w);assert.equal(png.readUInt32BE(20),h);
 }
 const index=read('public/index.html');assert.match(index,/rel="manifest"/);assert.match(index,/apple-touch-icon/);assert.match(index,/js\/pwa\.js/);
});
test('service worker caches only the generic offline screen, never private or stale game data',async()=>{
 const handlers={},adds=[],deleted=[];
 const cache={add:async r=>adds.push(r.url),match:async()=>new Response('offline')};
 const context=vm.createContext({self:{location:{origin:'https://example.test'},addEventListener:(n,fn)=>handlers[n]=fn,skipWaiting:async()=>{},clients:{claim:async()=>{}}},caches:{open:async()=>cache,keys:async()=>['cartaralho-offline-v0','unrelated'],delete:async k=>deleted.push(k)},Request:class{constructor(url){this.url=url;}},Response,URL,fetch:async()=>{throw Error('offline')}});
 vm.runInContext(read('public/sw.js'),context);
 let pending;handlers.install({waitUntil:p=>pending=p});await pending;assert.deepEqual(adds,['/offline.html']);
 handlers.activate({waitUntil:p=>pending=p});await pending;assert.deepEqual(deleted,['cartaralho-offline-v0']);
 for(const [url,mode,method] of [['https://example.test/api/game/hand','navigate','GET'],['https://example.test/js/auth.js','cors','GET'],['https://example.test/','navigate','POST']]){
  let intercepted=false;handlers.fetch({request:{url,mode,method},respondWith(){intercepted=true;}});assert.equal(intercepted,false,url);
 }
 handlers.fetch({request:{url:'https://example.test/',mode:'navigate',method:'GET'},respondWith:p=>pending=p});assert.equal(await (await pending).text(),'offline');
});
test('Pusher bootstrap retries and can recover after initial failures',async()=>{
 const memory=new Map();let attempts=0;
 const ctx=vm.createContext({localStorage:{getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)},setTimeout:fn=>{fn();return 0;},clearTimeout(){},setInterval(){},clearInterval(){},Pusher:class{constructor(){this.connection={bind(){}}}},Toast:{success(){},warning(){}},console});
 vm.runInContext(read('public/js/socket.js')+';globalThis.socket=SocketClient;',ctx);
 ctx.socket._getJSON=async()=>{attempts++;if(attempts<=3)throw Error('offline');return {success:true,pusherKey:'qa',pusherCluster:'mt1'};};
 await assert.rejects(ctx.socket._waitReady(),/offline/);
 assert.equal(ctx.socket._ready,null);
 await ctx.socket._waitReady();
 assert.ok(ctx.socket.pusher);assert.equal(attempts,4);
});
test('font files are served from the app, with licensed local copies',()=>{
 const css=read('public/css/fonts.css');
 for(const f of ['inter-latin','outfit-latin','inter-latin-ext','outfit-latin-ext']){
  assert.match(css,new RegExp('/assets/fonts/'+f+'\\.woff2'));
  assert.equal(fs.readFileSync(path.join(root,'public/assets/fonts',f+'.woff2')).subarray(0,4).toString(),'wOF2');
 }
 assert.doesNotMatch(read('public/index.html'),/fonts\.googleapis\.com/);
});
test('room recovery snapshot demands a logged-in member and never includes private hands',async()=>{
 const handler=require('../api/rooms/sync'),res=response();await handler({method:'GET',headers:{},query:{code:'TEST'}},res);assert.equal(res.statusCode,401);
 const store=require('../lib/roomStore'),original=store.loadRoom;
 store.loadRoom=async()=>({code:'TEST',state:'aguardando_jogadores',revision:1,creatorId:'actual',players:new Map([['actual',{userId:'actual',nickname:'Player',hand:['secret'],active:true,connected:true}],['other',{userId:'other',nickname:'Other',hand:['hidden'],active:true,connected:true}]]),playerOrder:['actual','other']});
 try{
  const stranger=response();await handler({method:'GET',headers:{},authUser:{id:'stranger'},query:{code:'TEST'}},stranger);assert.equal(stranger.statusCode,403);
  const member=response();await handler({method:'GET',headers:{},authUser:{id:'actual'},query:{code:'TEST'}},member);assert.equal(member.statusCode,200);assert.equal(member.body.players.length,2);assert.doesNotMatch(JSON.stringify(member.body),/secret|hidden/);
 }finally{store.loadRoom=original;}
});
test('HTTP recovery converges the lobby when the realtime channel is unavailable',async()=>{
 const emitted=[];
 const ctx=vm.createContext({localStorage:{getItem:()=>null},AuthClient:{headers:()=>({})},App:{state:{currentScreen:'lobby',roundNumber:0}},console});
 vm.runInContext(read('public/js/socket.js')+';globalThis.socket=SocketClient;',ctx);
 const s=ctx.socket;s.roomCode='TEST';s.pusher={connection:{state:'unavailable'}};s._emit=(type,data)=>emitted.push([type,data]);
 s._getJSON=async()=>({code:'TEST',state:'aguardando_jogadores',revision:1,players:[{nickname:'One'},{nickname:'Two'},{nickname:'Three'}]});
 await s._pollSnapshot();
 assert.equal(emitted.find(e=>e[0]==='player_list_update')[1].players.length,3);
 s.pusher.connection.state='connected';s.channel={subscribed:true};s._getJSON=async()=>{throw Error('must not poll healthy channel');};await s._pollSnapshot();
 assert.equal(emitted.filter(e=>e[0]==='player_list_update').length,1);
});
