'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=Number.parseInt(process.env.PORT,10)||3000,HOST='0.0.0.0',ROOT=path.join(__dirname,'public'),DB=process.env.DATA_FILE||path.join(__dirname,'data','rollflip.json');
const userStore=require('./users.js');
const WORKER=(process.env.ROBLOX_WORKER_URL||'https://rollflip-roblox-api.yougotproblem29.workers.dev').replace(/\/$/,'');
const OWNER_PASSWORD=process.env.OWNER_PASSWORD||'';
const SITE_OWNER_ID='12068706175';
const SUPABASE_URL=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
const SUPABASE_KEY=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY||'';
const sessions=new Map(),adminSessions=new Map();
let chatMessages=[],chatSequence=0,chatRate=new Map(),gameRecords=[],avatarCache=new Map(),diceRollRate=new Map();
let db={users:{},audit:[]};
let dbReady=false, dbInitError='';
function coinflipSupabaseHint(error){
 const raw=String(error&&error.message||error||'Supabase request failed');
 const match=raw.match(/^Supabase HTTP (\\d+):\\s*([\\s\\S]*)$/);
 const status=match?Number(match[1]):null;
 let payload={};
 if(match){try{payload=JSON.parse(match[2])}catch{}}
 const code=String(payload.code||'').slice(0,32);
 const message=String(payload.message||payload.error||'');
 if(code==='PGRST205'||/Could not find the table.*coinflip_rooms|coinflip_rooms.*schema cache/i.test(message)){
  return 'Supabase cannot see public.coinflip_rooms in its API schema cache. The setup SQL must be run in the same project as Railway SUPABASE_URL, then the PostgREST schema cache reloaded.';
 }
 if(code==='42P01'){
  return 'The public.coinflip_rooms table does not exist in the Supabase project Railway is connected to. Run the latest SUPABASE-SETUP.sql in that project.';
 }
 if(code==='42501'||/permission denied/i.test(message)){
  return 'Supabase denied access to public.coinflip_rooms. Check that Railway uses the correct service-role/secret key for the same project as SUPABASE_URL.';
 }
 if(status===401||status===403){
  return 'Supabase rejected Railway credentials. Check that SUPABASE_URL and SUPABASE_SECRET_KEY belong to the same Supabase project and that the key is a server-side secret/service-role key.';
 }
 if(status){
  return 'Supabase returned HTTP '+status+(code?' ('+code+')':'')+'. Check the Railway deploy logs for the full [coinflip] error.';
 }
 return 'Railway could not complete its request to Supabase. Check SUPABASE_URL and the Railway deploy logs for the full [coinflip] error.';
}
async function supabase(pathname,options={}){
 const response=await fetch(SUPABASE_URL+'/rest/v1/'+pathname,{...options,headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+SUPABASE_KEY,'Content-Type':'application/json',Prefer:'return=minimal',...(options.headers||{})}});
 const raw=await response.text();if(!response.ok)throw new Error('Supabase HTTP '+response.status+': '+raw.slice(0,500));return raw?JSON.parse(raw):null;
}
function rowToUser

const SITE_LAUNCH_WINDOW_MS=7*24*60*60*1000;
let siteLaunchCache={expiresAt:0,value:null};
async function getSiteLaunchControl(force=false){
 if(!force&&siteLaunchCache.value&&siteLaunchCache.expiresAt>Date.now())return siteLaunchCache.value;
 const rows=await supabase('upgrader_tax_settings?select=site_launch_at,site_release_approved,site_release_approved_at&id=eq.1&limit=1');
 const row=rows?.[0];
 if(!row||!row.site_launch_at)throw new Error('Site launch controls are not configured. Run SITE-LAUNCH-MIGRATION.sql in the Supabase project used by this server.');
 const startMs=Date.parse(row.site_launch_at);
 if(!Number.isFinite(startMs))throw new Error('The saved site launch timestamp is invalid. Check SITE-LAUNCH-MIGRATION.sql.');
 const deadlineMs=startMs+SITE_LAUNCH_WINDOW_MS,now=Date.now(),released=row.site_release_approved===true||row.site_release_approved==='true';
 const value={launchAt:new Date(startMs).toISOString(),deadlineAt:new Date(deadlineMs).toISOString(),serverNow:new Date(now).toISOString(),released,expired:now>=deadlineMs,locked:now>=deadlineMs&&!released};
 siteLaunchCache={value,expiresAt:now+1000};
 return value;
}
function sendLaunchLock(res,status=423){
 const file=path.join(ROOT,'launch-locked.html');
 fs.readFile(file,'utf8',(err,html)=>{
  if(err){res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});return res.end('This site is locked until its owner approves the release.')}
  res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'});
  res.end(html);
 });
}

function rowToUser(r){return {id:r.roblox_id,username:r.username,balance:Number(r.balance)||0,inventory:Array.isArray(r.inventory)?r.inventory:[],createdAt:r.created_at,lastLogin:r.last_login,banned:!!r.banned,muted:!!r.muted,banReason:r.ban_reason||'',muteReason:r.mute_reason||'',banUntil:r.ban_until||null,muteUntil:r.mute_until||null,kickUntil:r.kick_until||null,kickReason:r.kick_reason||''}}
async function persistUser(u){await supabase('users?on_conflict=roblox_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({roblox_id:String(u.id),username:u.username,balance:u.balance,inventory:u.inventory,banned:!!u.banned,muted:!!u.muted,ban_reason:u.banReason||'',mute_reason:u.muteReason||'',ban_until:u.banUntil||null,mute_until:u.muteUntil||null,kick_until:u.kickUntil||null,kick_reason:u.kickReason||'',created_at:u.createdAt,last_login:u.lastLogin||null})})}
async function initDatabase(){if(!SUPABASE_URL||!SUPABASE_KEY)throw new Error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY environment variable');const rows=await supabase('users?select=roblox_id,username,balance,inventory,banned,muted,ban_reason,mute_reason,ban_until,mute_until,kick_until,kick_reason,created_at,last_login');for(const r of rows||[]){const u=rowToUser(r);db.users[u.id]=u;}try{const logs=await supabase('audit?select=at,action,by,target,details&order=at.desc&limit=100');db.audit=logs||[]}catch(e){console.warn('[supabase] Audit table unavailable:',e.message)}console.log('[supabase] Loaded',Object.keys(db.users).length,'users')}
function send(res,status,data,headers={}){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data))}
function body(req){return new Promise((resolve,reject)=>{let raw='';req.on('data',c=>{raw+=c;if(raw.length>1e6)reject(new Error('Body too large'))});req.on('end',()=>{try{resolve(raw?JSON.parse(raw):{})}catch{reject(new Error('Invalid JSON'))}});req.on('error',reject)})}
function bearer(req){return (req.headers.authorization||'').replace(/^Bearer\s+/i,'')}
function audit(action,by,target,details={}){const entry={at:new Date().toISOString(),action,by,target,details};db.audit.unshift(entry);db.audit=db.audit.slice(0,500);supabase('audit',{method:'POST',body:JSON.stringify(entry)}).catch(e=>console.error('[supabase] Audit write failed:',e.message))}
function refreshUserRestrictions(u){
 const now=Date.now();let dirty=false;
 if(u.banned&&u.banUntil&&Number.isFinite(Date.parse(u.banUntil))&&Date.parse(u.banUntil)<=now){u.banned=false;u.banUntil=null;u.banReason='';dirty=true}
 if(u.muted&&u.muteUntil&&Number.isFinite(Date.parse(u.muteUntil))&&Date.parse(u.muteUntil)<=now){u.muted=false;u.muteUntil=null;u.muteReason='';dirty=true}
 if(u.kickUntil&&Number.isFinite(Date.parse(u.kickUntil))&&Date.parse(u.kickUntil)<=now){u.kickUntil=null;u.kickReason='';dirty=true}
 if(dirty)persistUser(u).catch(e=>console.warn('[moderation] Could not persist expired restriction:',e.message));
}
function userFor(req){const id=sessions.get(bearer(req)),u=id&&db.users[id];if(!u)return null;refreshUserRestrictions(u);if(u.banned)return null;if(u.kickUntil&&Date.parse(u.kickUntil)>Date.now())return null;return u}
function syncRpcPayload(payload){
 const updates=[...(payload?.user?[payload.user]:[]),...(Array.isArray(payload?.user_updates)?payload.user_updates:[])];
 for(const row of updates){
  const id=String(row?.roblox_id||row?.id||'');const user=db.users[id];if(!id||!user)continue;
  if(row.balance!==undefined)user.balance=Number(row.balance)||0;
  if(Array.isArray(row.inventory))user.inventory=row.inventory;
 }
}
function rpcErrorMessage(error,fallback){
 const raw=String(error?.message||error||'');
 const pos=raw.indexOf(': ');
 if(pos>=0){try{const parsed=JSON.parse(raw.slice(pos+2));if(parsed.message)return String(parsed.message)}catch{}}
 return fallback;
}

const autoMatchTimers=new Map(),autoMatchRunning=new Set(),autoMatchAttempts=new Map();
function queueMatchAutoPlay(game,code,delay=1700){
 const key=game+':'+code;
 if(autoMatchTimers.has(key)||autoMatchRunning.has(key)||!['coinflip','dice'].includes(game))return;
 const timer=setTimeout(async()=>{
  autoMatchTimers.delete(key);autoMatchRunning.add(key);
  let nextDelay=null;
  try{
   const table=game==='coinflip'?'coinflip_rooms':'dice_rooms';
   const rows=await supabase(table+'?select=*&code=eq.'+encodeURIComponent(code)+'&limit=1');
   const room=rows?.[0];
   if(!room||room.status!=='active'){autoMatchAttempts.delete(key);return}
   if(game==='coinflip'){
    const result=crypto.randomInt(0,2)===0?'H':'T';
    const winner=room.players.find(p=>p.side===result);
    if(!winner)throw new Error('Automatic Coinflip could not identify the winning player');
    const raw=await supabase('rpc/rollflip_settle_room',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({p_game:'coinflip',p_code:code,p_winner_id:String(winner.robloxId),p_result:result,p_players:null,p_rounds:null,p_scores:null})});
    const settled=Array.isArray(raw)?raw[0]:raw;syncRpcPayload(settled);
    const replay={players:room.players.map(p=>({username:p.username,side:p.side,showcase:p.showcase||null})),result,winner:winner.username,settlement:settled.settlement};
    const winIndex=room.players.findIndex(p=>String(p.robloxId)===String(winner.robloxId));
    const historyRows=room.players.map((p,i)=>({roblox_id:p.robloxId,username:p.username,game:'coinflip',result:i===winIndex?'win':'loss',score:i===winIndex?1:0,replay}));
    try{await supabase('game_history',{method:'POST',body:JSON.stringify(historyRows)})}catch(e){console.warn('[coinflip] Could not save automatic match history:',e.message)}
    autoMatchAttempts.delete(key);console.log('[coinflip] Automatic match finished:',code);return;
   }
   const faces=Array.from({length:4},()=>crypto.randomInt(0,6));
   const hits=room.players.map(p=>faces.filter(face=>(p.colors||[]).includes(face)).length);
   const best=Math.max(...hits),leaders=hits.map((n,i)=>n===best?i:-1).filter(i=>i>=0),winner=leaders.length===1&&best>0?leaders[0]:null;
   const players=room.players.map((p,i)=>({...p,score:Number(p.score||0)+(winner===i?1:0)}));
   const rounds=(room.rounds||[]).concat([{number:(room.rounds||[]).length+1,faces,hits,winner:winner===null?null:players[winner].username,at:new Date().toISOString()}]);
   const finished=players.some(p=>p.score>=Number(room.goal));
   if(finished){
    const winIndex=players.findIndex(p=>p.score>=Number(room.goal));
    const raw=await supabase('rpc/rollflip_settle_room',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({p_game:'dice',p_code:code,p_winner_id:String(players[winIndex].robloxId),p_result:null,p_players:players,p_rounds:rounds,p_scores:players.map(p=>p.score)})});
    const settled=Array.isArray(raw)?raw[0]:raw;syncRpcPayload(settled);
    const replay={mode:room.mode===2?'1v1':'1v1v1',goal:room.goal,colorCount:room.color_count,players:players.map(p=>({username:p.username,colors:p.colors})),rounds,settlement:settled.settlement};
    const historyRows=players.map((p,i)=>({roblox_id:p.robloxId,username:p.username,game:'dice',result:i===winIndex?'win':'loss',score:p.score,replay}));
    try{await supabase('game_history',{method:'POST',body:JSON.stringify(historyRows)})}catch(e){console.warn('[dice] Could not save automatic match history:',e.message)}
    autoMatchAttempts.delete(key);console.log('[dice] Automatic match finished:',code);return;
   }
   const changed=await supabase('dice_rooms?code=eq.'+encodeURIComponent(code)+'&status=eq.active&updated_at=eq.'+encodeURIComponent(room.updated_at),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({players,rounds,scores:players.map(p=>p.score),updated_at:new Date().toISOString()})});
   nextDelay=changed?.length?3200:900;
   autoMatchAttempts.delete(key);
  }catch(e){
   const tries=(autoMatchAttempts.get(key)||0)+1;autoMatchAttempts.set(key,tries);
   console.error('['+game+'] automatic match step failed for '+code+' (attempt '+tries+'):',e.message);
   if(tries<4)nextDelay=2200;
  }finally{
   autoMatchRunning.delete(key);
   if(nextDelay!==null)queueMatchAutoPlay(game,code,nextDelay);
  }
 },delay);
 if(typeof timer.unref==='function')timer.unref();
 autoMatchTimers.set(key,timer);
}
function inventoryItemValue(item){
 const n=Number(item?.val??item?.value);
 return Number.isFinite(n)&&n>0?n:0;
}
function adminFor(req){return adminSessions.has(bearer(req))}
let petCatalogCache={at:0,pets:null,rapFetchedAt:null};
let petRapCache={at:0,values:new Map(),fetchedAt:null};
async function loadPs99Rap(){
 if(petRapCache.values.size&&Date.now()-petRapCache.at<4*60*60*1000)return petRapCache;
 const response=await fetch('https://ps99.biggamesapi.io/api/rap',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw new Error('BIG Games RAP endpoint returned HTTP '+response.status);
 const payload=await response.json();if(payload.status&&payload.status!=='ok')throw new Error(payload.error?.message||'BIG Games RAP data is unavailable');
 const values=new Map();
 for(const row of Array.isArray(payload.data)?payload.data:[]){
  if(String(row.category||'').toLowerCase()!=='pet')continue;
  const name=String(row.configData?.id||row.configData?.name||'').trim(),pt=Number(row.configData?.pt||0),sh=!!row.configData?.sh,value=Number(row.value);
  if(name&&pt===0&&!sh&&Number.isFinite(value)&&value>0)values.set(name.toLowerCase(),value);
 }
 petRapCache={at:Date.now(),values,fetchedAt:new Date().toISOString()};
 console.log('[pets] Loaded',values.size,'normal-variant RAP prices from BIG Games');
 return petRapCache;
}
async function loadPs99Pets(){
 if(petCatalogCache.pets&&Date.now()-petCatalogCache.at<15*60*1000)return petCatalogCache.pets;
 let rap={values:new Map(),fetchedAt:null};try{rap=await loadPs99Rap()}catch(e){console.warn('[pets] Official RAP prices unavailable:',e.message)}
 const response=await fetch('https://ps99.biggamesapi.io/api/collection/Pets',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw new Error('PS99 pet database returned HTTP '+response.status);
 const payload=await response.json(),all=Array.isArray(payload.data)?payload.data:[];
 const pets=all.map(x=>{
  const name=String(x.configName||x.configData?.name||x.configData?.id||x.name||'').trim();
  const typeFields=[x.type,x.configData?.type,x.category,x.configData?.category,x.rarity,x.configData?.rarity,name]
   .map(v=>String(v||'').trim()).filter(Boolean);
  const match=typeFields.join(' ').match(/gargantuan|titanic|huge/i);
  const type=match?match[0].toLowerCase().replace(/^./,c=>c.toUpperCase()):'';
  const candidates=[x.configData?.thumbnail,x.configData?.icon,x.configData?.goldenThumbnail,x.configData?.goldenIcon,x.thumbnail,x.icon]
   .map(v=>String(v||'').trim()).filter(Boolean);
  const raw=candidates[0]||'';
  const direct=candidates.find(v=>/^https:\/\//i.test(v)&&/^https:\/\/ps99\.biggamesapi\.io\//i.test(v))||null;
  const asset=(raw.match(/(?:rbxassetid:\/\/|assetId[=\/])(\d+)/i)||raw.match(/\/(?:image|asset)\/(\d+)/i)||[])[1]
   ||(/^\d+$/.test(raw)?raw:null);
  return {name,type,asset,direct};
 }).filter(x=>x.name&&['Huge','Titanic','Gargantuan'].includes(x.type));
 const result=pets.map(p=>({
  name:p.name,type:p.type,
  imageUrl:p.direct||(p.asset?'https://ps99.biggamesapi.io/image/'+p.asset:null),
  rapValue:rap.values.get(p.name.toLowerCase())||null,
  rapSource:rap.values.has(p.name.toLowerCase())?'BIG Games RAP':'No RAP recorded',
  rapFetchedAt:rap.fetchedAt
 }));
 petCatalogCache={at:Date.now(),pets:result,rapFetchedAt:rap.fetchedAt};
 console.log('[pets] Loaded',result.length,'PS99 Huge/Titanic/Gargantuan pets by category');
 return result;
}

const CHAT_BLOCKED_WORDS=['fuck','fucking','fucker','motherfucker','shit','shitty','bullshit','bitch','bitching','bastard','asshole','dickhead','dick','cock','cocksucker','pussy','cunt','whore','slut','faggot','fag','nigger','nigga','retard','kys','kill yourself','puta','puto','mierda','joder','coño'];
function containsBlockedChatWord(value){
 const normalized=String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[0]/g,'o').replace(/[1!|]/g,'i').replace(/[3]/g,'e').replace(/[4@]/g,'a').replace(/[5$]/g,'s').replace(/[7]/g,'t');
 return CHAT_BLOCKED_WORDS.some(word=>new RegExp('(^|[^a-z])'+word.split('').join('[^a-z]*')+'($|[^a-z])','i').test(normalized));
}
function validDiceColors(value,count){if(!Array.isArray(value)||value.length!==count)return false;const values=value.map(Number);return values.every(x=>Number.isInteger(x)&&x>=0&&x<=5)&&new Set(values).size===values.length;}
function showcaseFromInventory(u,itemId){
 if(itemId===undefined||itemId===null||itemId==='')return null;
 const item=(Array.isArray(u.inventory)?u.inventory:[]).find(p=>String(p.id)===String(itemId));
 if(!item)throw new Error('That showcase pet is not in your RollFlip collection.');
 let imageUrl='';
 try{const parsed=new URL(String(item.imageUrl||item.image||''));if(parsed.protocol==='https:'&&(parsed.hostname==='ps99.biggamesapi.io'||parsed.hostname==='tr.rbxcdn.com'||parsed.hostname.endsWith('.rbxcdn.com')))imageUrl=parsed.href}catch{}
 return {id:String(item.id),name:String(item.name||'Pet').slice(0,80),imageUrl};
}

async function api(req,res,url){
  if(req.method==='GET'&&url.pathname==='/api/site-launch'){
   try{return send(res,200,await getSiteLaunchControl())}
   catch(e){console.error('[launch] Public status unavailable:',e.message);return send(res,503,{error:e.message})}
  }
  if(!url.pathname.startsWith('/api/admin/')){
   try{const launch=await getSiteLaunchControl();if(launch.locked)return send(res,423,{error:'The seven-day launch window has ended. Site access is waiting for owner approval.'})}
   catch(e){console.error('[launch] Public API blocked until launch controls are configured:',e.message);return send(res,503,{error:'Site launch controls are not configured. The owner must run SITE-LAUNCH-MIGRATION.sql in Supabase.'})}
  }

 const avatarMatch=url.pathname.match(new RegExp('^/api/avatar-headshot/([0-9]{1,20})$'));
 if(req.method==='GET'&&avatarMatch){
  const userId=avatarMatch[1],cached=avatarCache.get(userId);
  if(cached&&Date.now()-cached.at<12*60*60*1000){res.writeHead(200,{'Content-Type':cached.type,'Cache-Control':'public, max-age=43200'});return res.end(cached.bytes)}
  try{
   const meta=await fetch('https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds='+encodeURIComponent(userId)+'&size=150x150&format=Png&isCircular=true',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)});
   if(!meta.ok)throw new Error('Roblox thumbnail service returned HTTP '+meta.status);
   const data=await meta.json(),imageUrl=data?.data?.[0]?.imageUrl;
   if(!imageUrl) return send(res,404,{error:'Roblox avatar is not available'});
   const parsedImageUrl=new URL(imageUrl);
   if(parsedImageUrl.protocol!=='https:'||!(parsedImageUrl.hostname==='rbxcdn.com'||parsedImageUrl.hostname.endsWith('.rbxcdn.com')))throw new Error('Unexpected Roblox thumbnail host');
   const imageResponse=await fetch(parsedImageUrl,{signal:AbortSignal.timeout(12000)});
   if(!imageResponse.ok)throw new Error('Roblox avatar image could not be loaded');
   const type=imageResponse.headers.get('content-type')||'image/png';
   if(!type.startsWith('image/'))throw new Error('Roblox thumbnail response was not an image');
   const bytes=Buffer.from(await imageResponse.arrayBuffer());
   if(bytes.length>2*1024*1024)throw new Error('Roblox avatar image is too large');
   avatarCache.set(userId,{at:Date.now(),type,bytes});
   if(avatarCache.size>300)avatarCache.delete(avatarCache.keys().next().value);
   res.writeHead(200,{'Content-Type':type,'Cache-Control':'public, max-age=43200','X-Content-Type-Options':'nosniff'});
   return res.end(bytes);
  }catch(e){console.warn('[avatar] Thumbnail fetch failed for',userId,e.message);return send(res,502,{error:'Could not load Roblox avatar'})}
 }

 
  const coinRoomPath=url.pathname.match(/^\/api\/coinflip\/rooms\/([A-F0-9]{8})(?:\/(join|flip|cancel|leave))?$/);
 if(req.method==='GET'&&url.pathname==='/api/coinflip/rooms'){
  const u=userFor(req);
  try{
   const rows=await supabase('coinflip_rooms?select=*&status=in.(waiting,active,finished)&order=created_at.desc&limit=100')||[];
   const visible=rows.map(x=>({...x,players:x.players||[]}));
   const playable=visible.filter(x=>Number(x.stake?.value)>0);
   const own=u?playable.filter(x=>x.players.some(p=>String(p.robloxId)===String(u.id))):[];
   const current=own.find(x=>x.status==='waiting'||x.status==='active')||own.find(x=>x.status==='finished')||null;
   for(const activeRoom of playable.filter(x=>x.status==='active'))queueMatchAutoPlay('coinflip',activeRoom.code);
   return send(res,200,{rooms:playable.filter(x=>x.status==='waiting'||x.status==='active'),active:current});
  }catch(e){console.error('[coinflip] room list failed:',e.message);return send(res,503,{error:'Coinflip rooms are unavailable: '+coinflipSupabaseHint(e)})}
 }
 if(req.method==='POST'&&url.pathname==='/api/coinflip/rooms'){
  const u=userFor(req);if(!u)return send(res,401,{error:'Sign in to create a Coinflip room'});
  const b=await body(req),side=String(b.side||''),stakeKind=String(b.stakeKind||''),stakeAmount=Number(b.stakeAmount)||0,stakeItemId=String(b.stakeItemId||'');
  if(!['H','T'].includes(side))return send(res,400,{error:'Choose Heads or Tails'});
  if(stakeKind==='gems'&&(!Number.isSafeInteger(stakeAmount)||stakeAmount<1||stakeAmount>u.balance))return send(res,400,{error:'Choose a gem stake you can afford'});
  if(stakeKind==='pet'&&!u.inventory.some(x=>String(x.id)===stakeItemId))return send(res,400,{error:'Choose a pet from your inventory'});
  if(!['gems','pet'].includes(stakeKind))return send(res,400,{error:'Choose Gems or Pet as your stake'});
  let showcase=null;if(stakeKind==='pet'){try{showcase=showcaseFromInventory(u,stakeItemId)}catch(e){return send(res,400,{error:e.message})}}
  const code=crypto.randomBytes(4).toString('hex').toUpperCase(),now=new Date().toISOString();
  const row={code,host_roblox_id:String(u.id),host_username:u.username,players:[{robloxId:String(u.id),username:u.username,side,showcase}],status:'waiting',result:null,winner_roblox_id:null,created_at:now,updated_at:now};
  try{
   const raw=await supabase('rpc/rollflip_create_room',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({p_game:'coinflip',p_room:row,p_user_id:String(u.id),p_stake_kind:stakeKind,p_stake_amount:stakeAmount,p_stake_item_id:stakeItemId})});
   const result=Array.isArray(raw)?raw[0]:raw;syncRpcPayload(result);return send(res,201,{room:result.room});
  }catch(e){return send(res,400,{error:rpcErrorMessage(e,'Could not create room. Check the latest Supabase setup SQL.')})}
 }
 if(coinRoomPath){
  const u=userFor(req);
  const code=coinRoomPath[1],action=coinRoomPath[2]||'view';let room;
  if(!u&&!(req.method==='GET'&&action==='view'))return send(res,401,{error:'Sign in to join or manage this Coinflip room'});
  try{const rows=await supabase('coinflip_rooms?select=*&code=eq.'+code+'&limit=1');room=rows?.[0]}
  catch(e){console.error('[coinflip] room read failed:',e.message);return send(res,503,{error:'Coinflip rooms are unavailable: '+coinflipSupabaseHint(e)})}
  if(!room)return send(res,404,{error:'Coinflip room not found'});
  room.players=room.players||[];const myIndex=u?room.players.findIndex(p=>String(p.robloxId)===String(u.id)):-1;
  if(action==='view'){
   if(u&&myIndex<0)return send(res,403,{error:'Join this room to view it'});
   if(room.status==='active')queueMatchAutoPlay('coinflip',code);
   return send(res,200,{room});
  }
  if(action==='join'&&req.method==='POST'){
   const b=await body(req),stakeKind=String(b.stakeKind||''),stakeAmount=Number(b.stakeAmount)||0,stakeItemId=String(b.stakeItemId||'');
   if(!['gems','pet'].includes(stakeKind))return send(res,400,{error:'Choose Gems or Pet as your stake'});
   if(stakeKind==='gems'&&(!Number.isSafeInteger(stakeAmount)||stakeAmount<1||stakeAmount>u.balance))return send(res,400,{error:'Choose a gem stake you can afford'});
   if(stakeKind==='pet'&&!u.inventory.some(x=>String(x.id)===stakeItemId))return send(res,400,{error:'Choose a pet from your inventory'});
   let showcase=null;if(stakeKind==='pet'){try{showcase=showcaseFromInventory(u,stakeItemId)}catch(e){return send(res,400,{error:e.message})}}
   const hostSide=room.players[0].side,side=hostSide==='H'?'T':'H';
   const player={robloxId:String(u.id),username:u.username,side,showcase};
   try{
    const raw=await supabase('rpc/rollflip_join_room',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({p_game:'coinflip',p_code:code,p_user_id:String(u.id),p_player:player,p_stake_kind:stakeKind,p_stake_amount:stakeAmount,p_stake_item_id:stakeItemId})});
    const result=Array.isArray(raw)?raw[0]:raw;syncRpcPayload(result);if(result.room?.status==='active')queueMatchAutoPlay('coinflip',code);return send(res,200,{room:result.room});
   }catch(e){return send(res,409,{error:rpcErrorMessage(e,'Could not join this room')})}
  }
  if((action==='cancel'||action==='leave')&&req.method==='POST'){
   try{
    const raw=await supabase('rpc/rollflip_exit_room',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({p_game:'coinflip',p_code:code,p_user_id:String(u.id)})});
    const result=Array.isArray(raw)?raw[0]:raw;syncRpcPayload(result);return send(res,200,result.cancelled?{ok:true}:{room:result.room});
   }catch(e){return send(res,409,{error:rpcErrorMessage(e,'Could not cancel or leave this room')})}
  }
  if(action==='flip'&&req.method==='POST'){
   if(String(room.host_roblox_id)!==String(u.id))return send(res,403,{error:'Only the room creator can flip'});
   if(room.status!=='active')return send(res,409,{error:'Waiting for another player to join'});
   const result=crypto.randomInt(0,2)===0?'H':'T';
   const winner=room.players.find(p=>p.side===result);if(!winner)return send(res,503,{error:'The winning player could not be identified'});
   try{
    const raw=await supabase('rpc/rollflip_settle_room',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({p_game:'coinflip',p_code:code,p_winner_id:String(winner.robloxId),p_result:result,p_players:null,p_rounds:null,p_scores:null})});
    const settled=Array.isArray(raw)?raw[0]:raw;syncRpcPayload(settled);
    const replay={players:room.players.map(p=>({username:p.username,side:p.side,showcase:p.showcase||null})),result,winner:winner.username,settlement:settled.settlement};
    const winIndex=room.players.findIndex(p=>String(p.robloxId)===String(winner.robloxId));
    const historyRows=room.players.map((p,i)=>({roblox_id:p.robloxId,username:p.username,game:'coinflip',result:i===winIndex?'win':'loss',score:i===winIndex?1:0,replay}));
    try{await supabase('game_history',{method:'POST',body:JSON.stringify(historyRows)})}catch(e){console.warn('[coinflip] Could not save game history:',e.message)}
    return send(res,200,{room:settled.room,settlement:settled.settlement});
   }catch(e){console.error('[coinflip] settle failed:',e.message);return send(res,409,{error:rpcErrorMessage(e,'Could not settle this Coinflip')})}
  }
  return send(res,405,{error:'Unsupported Coinflip room action'});
 }

const diceRoomPath=url.pathname.match(/^\/api\/dice\/rooms\/([A-F0-9]{8})(?:\/(join|roll|cancel|leave))?$/);
 if(req.method==='GET'&&url.pathname==='/api/dice/rooms'){
  const u=userFor(req);
  try{
   const rows=await supabase('dice_rooms?select=code,host_roblox_id,host_username,mode,color_count,goal,players,status,rounds,scores,stake,settlement,created_at,updated_at&status=in.(waiting,active)&order=created_at.desc&limit=100')||[];
   const visible=rows.map(x=>({...x,players:x.players||[],rounds:x.rounds||[],scores:x.scores||[]}));
   const playable=visible.filter(x=>Number(x.stake?.value)>0);
   const active=u?playable.find(x=>x.players.some(p=>String(p.robloxId)===String(u.id)))||null:null;
   for(const activeRoom of playable.filter(x=>x.status==='active'))queueMatchAutoPlay('dice',activeRoom.code);
   return send(res,200,{rooms:playable.filter(x=>x.status==='waiting'||x.status==='active'),active});
  }catch(e){console.error('[dice] room list failed:',e.message);return send(res,503,{error:'Dice rooms are not ready yet. Run the updated SUPABASE-SETUP.sql.'})}
 }
 if(req.method==='POST'&&url.pathname==='/api/dice/rooms'){
  const u=userFor(req);if(!u)return send(res,401,{error:'Sign in to create a Dice room'});
  const b=await body(req),mode=Number(b.mode),count=Number(b.colorCount),goal=Number(b.goal||2);
  const stakeKind=String(b.stakeKind||''),stakeAmount=Number(b.stakeAmount)||0,stakeItemId=String(b.stakeItemId||'');
  if(![2,3].includes(mode))return send(res,400,{error:'Choose 1v1 or 1v1v1'});
  if(!Number.isInteger(count)||count<1||count>2||!validDiceColors(b.colors,count))return send(res,400,{error:'Choose 1 or 2 different colours'});
  if(![2,3].includes(goal))return send(res,400,{error:'Choose First to 2 or First to 3'});
  if(!['gems','pet'].includes(stakeKind))return send(res,400,{error:'Choose Gems or Pet as your stake'});
  if(stakeKind==='gems'&&(!Number.isSafeInteger(stakeAmount)||stakeAmount<1||stakeAmount>u.balance))return send(res,400,{error:'Choose a gem stake you can afford'});
  if(stakeKind==='pet'&&!u.inventory.some(x=>String(x.id)===stakeItemId))return send(res,400,{error:'Choose a pet from your inventory'});
  let showcase=null;if(stakeKind==='pet'){try{showcase=showcaseFromInventory(u,stakeItemId)}catch(e){return send(res,400,{error:e.message})}}
  const code=crypto.randomBytes(4).toString('hex').toUpperCase(),now=new Date().toISOString();
  const row={code,host_roblox_id:String(u.id),host_username:u.username,mode,color_count:count,goal,
   players:[{robloxId:String(u.id),username:u.username,colors:b.colors.map(Number),showcase,score:0}],
   status:'waiting',rounds:[],scores:[0],created_at:now,updated_at:now};
  try{
   const raw=await supabase('rpc/rollflip_create_room',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({p_game:'dice',p_room:row,p_user_id:String(u.id),p_stake_kind:stakeKind,p_stake_amount:stakeAmount,p_stake_item_id:stakeItemId})});
   const result=Array.isArray(raw)?raw[0]:raw;syncRpcPayload(result);return send(res,201,{room:result.room});
  }catch(e){return send(res,400,{error:rpcErrorMessage(e,'Could not create Dice room. Check the latest database migration.')})}
 }
 if(diceRoomPath){
  const u=userFor(req);
  const code=diceRoomPath[1],action=diceRoomPath[2]||'view';let room;
  if(!u&&!(req.method==='GET'&&action==='view'))return send(res,401,{error:'Sign in to join or manage this Dice room'});
  try{const rows=await supabase('dice_rooms?select=*&code=eq.'+code+'&limit=1');room=rows?.[0]}
  catch(e){return send(res,503,{error:'Dice rooms are not ready yet. Run the updated SUPABASE-SETUP.sql.'})}
  if(!room)return send(res,404,{error:'Dice room not found'});
  room.players=room.players||[];room.rounds=room.rounds||[];
  const myIndex=u?room.players.findIndex(p=>String(p.robloxId)===String(u.id)):-1;
  if(action==='view'){
   if(u&&myIndex<0)return send(res,403,{error:'Join this room to view its match'});if(room.status==='active')queueMatchAutoPlay('dice',code);return send(res,200,{room});
  }
  if(action==='join'&&req.method==='POST'){
   const b=await body(req),stakeKind=String(b.stakeKind||''),stakeAmount=Number(b.stakeAmount)||0,stakeItemId=String(b.stakeItemId||'');
   if(!validDiceColors(b.colors,Number(room.color_count)))return send(res,400,{error:'Choose exactly '+room.color_count+' different colours'});
   if(!['gems','pet'].includes(stakeKind))return send(res,400,{error:'Choose Gems or Pet as your stake'});
   if(stakeKind==='gems'&&(!Number.isSafeInteger(stakeAmount)||stakeAmount<1||stakeAmount>u.balance))return send(res,400,{error:'Choose a gem stake you can afford'});
   if(stakeKind==='pet'&&!u.inventory.some(x=>String(x.id)===stakeItemId))return send(res,400,{error:'Choose a pet from your inventory'});
   let showcase=null;if(stakeKind==='pet'){try{showcase=showcaseFromInventory(u,stakeItemId)}catch(e){return send(res,400,{error:e.message})}}
   const player={robloxId:String(u.id),username:u.username,colors:b.colors.map(Number),showcase,score:0};
   try{
    const raw=await supabase('rpc/rollflip_join_room',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({p_game:'dice',p_code:code,p_user_id:String(u.id),p_player:player,p_stake_kind:stakeKind,p_stake_amount:stakeAmount,p_stake_item_id:stakeItemId})});
    const result=Array.isArray(raw)?raw[0]:raw;syncRpcPayload(result);if(result.room?.status==='active')queueMatchAutoPlay('dice',code);return send(res,200,{room:result.room});
   }catch(e){return send(res,409,{error:rpcErrorMessage(e,'Could not join this Dice room')})}
  }
  if((action==='cancel'||action==='leave')&&req.method==='POST'){
   try{
    const raw=await supabase('rpc/rollflip_exit_room',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({p_game:'dice',p_code:code,p_user_id:String(u.id)})});
    const result=Array.isArray(raw)?raw[0]:raw;syncRpcPayload(result);return send(res,200,result.cancelled?{ok:true}:{room:result.room});
   }catch(e){return send(res,409,{error:rpcErrorMessage(e,'Could not cancel or leave this Dice room')})}
  }
  if(action==='roll'&&req.method==='POST'){
   if(String(room.host_roblox_id)!==String(u.id))return send(res,403,{error:'Only the room creator can roll'});
   if(room.status!=='active')return send(res,409,{error:'Waiting for all players to join'});
   const last=diceRollRate.get(code)||0;if(Date.now()-last<1200)return send(res,429,{error:'Please wait before the next roll'});
   diceRollRate.set(code,Date.now());
   const faces=Array.from({length:4},()=>crypto.randomInt(0,6));
   const hits=room.players.map(p=>faces.filter(face=>(p.colors||[]).includes(face)).length);
   const best=Math.max(...hits),leaders=hits.map((n,i)=>n===best?i:-1).filter(i=>i>=0),winner=leaders.length===1&&best>0?leaders[0]:null;
   const players=room.players.map((p,i)=>({...p,score:Number(p.score||0)+(winner===i?1:0)}));
   const rounds=room.rounds.concat([{number:room.rounds.length+1,faces,hits,winner:winner===null?null:players[winner].username,at:new Date().toISOString()}]);
   const finished=players.some(p=>p.score>=Number(room.goal)),now=new Date().toISOString();
   try{
    let updated,settlement=null;
    if(finished){
     const winIndex=players.findIndex(p=>p.score>=Number(room.goal));
     const settledRaw=await supabase('rpc/rollflip_settle_room',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({p_game:'dice',p_code:code,p_winner_id:String(players[winIndex].robloxId),p_result:null,p_players:players,p_rounds:rounds,p_scores:players.map(p=>p.score)})});
     const settled=Array.isArray(settledRaw)?settledRaw[0]:settledRaw;syncRpcPayload(settled);updated=settled.room;settlement=settled.settlement;
     const replay={mode:room.mode===2?'1v1':'1v1v1',goal:room.goal,colorCount:room.color_count,players:players.map(p=>({username:p.username,colors:p.colors})),rounds,settlement};
     const historyRows=players.map((p,i)=>({roblox_id:p.robloxId,username:p.username,game:'dice',result:i===winIndex?'win':'loss',score:p.score,replay}));
     try{await supabase('game_history',{method:'POST',body:JSON.stringify(historyRows)})}catch(e){console.warn('[dice] Could not persist match history:',e.message)}
    }else{
     const changed=await supabase('dice_rooms?code=eq.'+code+'&status=eq.active&updated_at=eq.'+encodeURIComponent(room.updated_at),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({players,rounds,scores:players.map(p=>p.score),updated_at:now})});
     if(!changed?.length)return send(res,409,{error:'Room changed. Refresh before rolling again.'});updated=changed[0];
    }
    return send(res,200,{room:updated,roll:rounds[rounds.length-1],settlement});
   }catch(e){console.error('[dice] roll failed:',e.message);return send(res,409,{error:rpcErrorMessage(e,'Could not save this roll')})}
  }
  return send(res,405,{error:'Unsupported Dice room action'});
 }
 if(req.method==='GET'&&url.pathname==='/api/upgrader/house-stock'){
  const u=userFor(req);
  try{
   const [rows,settings]=await Promise.all([
    supabase('upgrader_house_stock?select=item_key,item_name,category,value,quantity,image_url,updated_at&quantity=gt.0'),
    supabase('upgrader_tax_settings?select=tax_percent,owner_roblox_id,win_zone_offset&id=eq.1&limit=1')
   ]);
   const order={Gems:0,Gargantuan:1,Titanic:2,Huge:3};
   rows.sort((a,b)=>(order[a.category]??9)-(order[b.category]??9)||Number(b.value)-Number(a.value)||a.item_name.localeCompare(b.item_name));
   return send(res,200,{taxPercent:Number(settings?.[0]?.tax_percent)||0,winZoneOffset:Number(settings?.[0]?.win_zone_offset)||0,isOwner:!!u&&String(u.id)===SITE_OWNER_ID,stock:rows.map(x=>({item_key:x.item_key,name:x.item_name,category:x.category,value:Number(x.value),quantity:x.category==='Gems'?(Number(x.quantity)>0?1:0):Number(x.quantity),image_url:x.image_url,updated_at:x.updated_at}))});
  }catch(e){console.error('[upgrader] House stock load failed:',e.message);return send(res,503,{error:'House stock or tax settings are not set up yet. Run the latest SUPABASE-SETUP.sql.'})}
 }
 
 if(req.method==='POST'&&url.pathname==='/api/upgrader/roll'){
  const u=userFor(req);if(!u)return send(res,401,{error:'Sign in to use the Upgrader'});
  const b=await body(req),startKind=String(b.startKind||'pet'),startItemId=String(b.startItemId||''),targetKey=String(b.targetKey||'');
  if(!['pet','gems'].includes(startKind)||!targetKey||targetKey.length>80)return send(res,400,{error:'Choose a starting item and a house-stock target'});
  let startValue=0,startGems=0;
  if(startKind==='gems'){
   startGems=Number(b.startGems);
   if(!Number.isSafeInteger(startGems)||startGems<1||startGems>u.balance)return send(res,400,{error:'Choose a whole gem amount available in your RollFlip balance'});
   startValue=startGems;
  }else{
   const start=(Array.isArray(u.inventory)?u.inventory:[]).find(x=>String(x.id)===startItemId);
   if(!start)return send(res,400,{error:'That starting pet is no longer in your inventory. Refresh the Upgrader.'});
   const raw=Number(start.val??start.value);if(!Number.isSafeInteger(raw)||raw<1)return send(res,400,{error:'This pet has no verified gem value. Ask the owner to set its RAP or a manual value before upgrading.'});startValue=raw;
  }
  try{
   const rows=await supabase('upgrader_house_stock?select=item_key,item_name,category,value,quantity&item_key=eq.'+encodeURIComponent(targetKey)+'&quantity=gt.0&limit=1');
   const target=rows?.[0];if(!target)return send(res,409,{error:'That target is out of stock. Refresh the house stock.'});
   const targetValue=target.category==='Gems'?Number(b.targetGems):Number(target.value),availableTarget=Number(target.value)*Number(target.quantity),ratio=targetValue/startValue;
   if(target.category==='Gems'&&(!Number.isSafeInteger(targetValue)||targetValue<1||targetValue>availableTarget))return send(res,400,{error:'Choose a whole gem prize within the available house stock.'});
   if(!(targetValue>startValue))return send(res,400,{error:'The target must be worth more than the starting item.'});
   if(target.category==='Huge'&&ratio<1.6)return send(res,400,{error:'Huge targets require at least a 1.6× value jump, keeping win odds at 60% or lower.'});
   const chance=Math.min(66,95/ratio);
   const rollId=crypto.randomUUID();
   const raw=await supabase('rpc/rollflip_upgrader_roll',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({
    p_player_id:String(u.id),p_start_kind:startKind,p_start_item_id:startItemId,p_start_gems:startGems,
    p_target_key:targetKey,p_chance:chance,p_reward_id:rollId,p_target_gems:target.category==='Gems'?targetValue:null
   })});
   const row=Array.isArray(raw)?raw[0]:raw;if(!row)return send(res,503,{error:'The Upgrader did not return a result. Try again.'});
   u.inventory=Array.isArray(row.new_inventory)?row.new_inventory:u.inventory;
   u.balance=Number(row.new_balance??u.balance)||0;
   const ownerUser=db.users[SITE_OWNER_ID];
   if(ownerUser&&row.owner_balance!==null&&row.owner_balance!==undefined)ownerUser.balance=Number(row.owner_balance)||0;
   return send(res,200,{won:!!row.won,chance,multiplier:ratio,balance:u.balance,inventory:u.inventory,
    stockQuantity:Number(row.remaining_stock)||0,target:target.item_name,grossValue:targetValue,
    taxPercent:Number(row.tax_percent)||0,taxAmount:Number(row.tax_amount)||0,netValue:Number(row.net_value)||0,
    ownerBalance:row.owner_balance===null?null:Number(row.owner_balance),startValue,startKind});
  }catch(e){
   console.error('[upgrader] roll failed:',e.message);
   if(String(e?.message||e).includes('PGRST202'))return send(res,503,{error:'Supabase is still exposing the old 7-argument Upgrader RPC. Run UPGRADER-FIX.sql in the Supabase SQL Editor, then retry.'});
   const message=rpcErrorMessage(e,'The Upgrader could not complete this roll. Check the database migration and Railway logs.');
   return send(res,409,{error:message});
  }
 }
 if(req.method==='GET'&&url.pathname==='/api/upgrader/stock'){
  const u=userFor(req);if(!u)return send(res,401,{error:'Sign in to view upgrade stock'});
  try{const rows=await supabase("upgrader_stock?select=item_key,label,quantity,updated_at&item_key=eq.upgrade-item&limit=1");return send(res,200,{stock:rows?.[0]||{item_key:'upgrade-item',label:'Upgrade Attempts',quantity:0}})}
  catch(e){return send(res,503,{error:'Upgrade stock is not set up yet. Run the updated SUPABASE-SETUP.sql.'})}
 }
 if(req.method==='POST'&&url.pathname==='/api/upgrader/stock/use'){
  const u=userFor(req);if(!u)return send(res,401,{error:'Sign in to use the Upgrader'});
  try{
   const rows=await supabase('upgrader_stock?select=item_key,quantity,updated_at&item_key=eq.upgrade-item&limit=1'),stock=rows?.[0];
   if(!stock||Number(stock.quantity)<1)return send(res,409,{error:'The Upgrader is out of stock. Ask the owner to restock it.'});
   const changed=await supabase('upgrader_stock?item_key=eq.upgrade-item&quantity=eq.'+Number(stock.quantity)+'&updated_at=eq.'+encodeURIComponent(stock.updated_at),{
    method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({quantity:Number(stock.quantity)-1,updated_at:new Date().toISOString()})
   });
   if(!changed?.length)return send(res,409,{error:'Stock changed. Please try again.'});
   return send(res,200,{quantity:Number(changed[0].quantity)});
  }catch(e){console.error('[upgrader] stock use failed:',e.message);return send(res,503,{error:'Upgrader stock is unavailable. Run the updated database migration.'})}
 }
 if(req.method==='GET'&&url.pathname==='/api/pets'){
  try{return send(res,200,{pets:await loadPs99Pets(),source:'BIG Games public PS99 database'})}
  catch(e){console.error('[pets] Catalogue load failed:',e.message);return send(res,502,{error:'Could not load the PS99 pet catalogue right now'})}
 }

 if((req.method==='GET'||req.method==='HEAD')&&(url.pathname==='/healthz'||url.pathname==='/api/health'))return send(res,200,{ok:true,service:'rollflip',status:'ready',database:dbReady?'connected':'connecting',databaseError:dbReady?undefined:(dbInitError||undefined)});
 if(req.method==='POST'&&url.pathname==='/api/register'){
  if(!dbReady)return send(res,503,{error:'Database is not ready yet. Please retry shortly.'});
  const startedAt=Date.now();
  const b=await body(req),username=String(b.username||'').trim(),userId=String(b.userId||''),code=String(b.code||'');
  console.log('[register] request received', {username,userId,at:new Date().toISOString()});
  if(!/^[A-Za-z0-9_]{3,20}$/.test(username)||!/^[0-9]{1,20}$/.test(userId)||!/^RF-[A-F0-9]{6}$/i.test(code))return send(res,400,{error:'Invalid registration details'});
  // Re-check the public Roblox bio server-side before creating an account.
  // Bound both the network request and response parsing so the browser never waits forever.
  let vr=null;
  const verifyController=new AbortController();
  const verifyTimer=setTimeout(()=>verifyController.abort(),12000);
  try {
   const verifyResponse=await fetch(WORKER+'/api/verify',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({userId,code}),signal:verifyController.signal});
   const verifyText=await verifyResponse.text();
   try{vr=JSON.parse(verifyText)}catch{vr={error:'Verification service returned an invalid response'}}
   if(!verifyResponse.ok)console.error('[register] Worker returned HTTP',verifyResponse.status,vr);
  }catch(e){
   console.error('[register] Worker verification request failed:',e&&e.message||e);
   return send(res,502,{error:e&&e.name==='AbortError'?'Roblox verification service timed out. Please try again.':'Could not reach the Roblox verification service. Please try again.'});
  }finally{clearTimeout(verifyTimer)}
  if(!vr||!vr.verified)return send(res,403,{error:vr?.filtered?'Roblox filtered the verification text in your About section. Use the short code and make sure it appears exactly as shown.':(vr?.error||'Roblox bio verification failed. Make sure the exact short code is visible in your About section, then try again.')});
  // Never allow a valid code on one Roblox profile to register under another username.
  if(String(vr.userId||'')!==userId||String(vr.username||'').toLowerCase()!==username.toLowerCase())return send(res,403,{error:'The Roblox username and user ID do not match. Please restart verification with your current Roblox username.'});
  let u=db.users[userId];if(!u)u=db.users[userId]={id:userId,username,balance:0,inventory:[],createdAt:new Date().toISOString(),banned:false,muted:false,banReason:'',muteReason:'',banUntil:null,muteUntil:null,kickUntil:null,kickReason:''};
  refreshUserRestrictions(u);
  if(u.banned)return send(res,403,{banned:true,banReason:u.banReason,banUntil:u.banUntil,error:'This account is banned'});
  if(u.kickUntil&&Date.parse(u.kickUntil)>Date.now())return send(res,403,{kicked:true,kickUntil:u.kickUntil,error:'This account is temporarily kicked until '+new Date(u.kickUntil).toLocaleString()});
  u.username=username;u.lastLogin=new Date().toISOString();try{await persistUser(u)}catch(e){console.error('[supabase] User save failed:',e.message);return send(res,503,{error:'Could not save your account. Please try again.'})}console.log('[register] user saved', {userId,elapsedMs:Date.now()-startedAt});if(u.banned)return send(res,403,{banned:true,banReason:u.banReason,error:'This account is banned'});
  const token=crypto.randomBytes(32).toString('hex');sessions.set(token,userId);return send(res,200,{token,balance:u.balance,inventory:u.inventory});
 }
 if(req.method==='POST'&&url.pathname==='/api/tip'){
  const sender=userFor(req);if(!sender)return send(res,401,{error:'Sign in before sending a tip'});
  const b=await body(req),recipientId=String(b.recipientId||SITE_OWNER_ID),amount=Number(b.amount);
  if(recipientId!==SITE_OWNER_ID)return send(res,403,{error:'Tips are currently enabled for the site owner only'});
  if(String(sender.id)===recipientId)return send(res,400,{error:'You cannot tip your own account'});
  if(!Number.isSafeInteger(amount)||amount<1||amount>1000000)return send(res,400,{error:'Tip amount must be a whole number from 1 to 1,000,000 gems'});
  const recipient=db.users[recipientId];if(!recipient)return send(res,409,{error:'The site owner must register a RollFlip account before receiving tips'});
  try{
   const result=await supabase('rpc/rollflip_tip_gems',{method:'POST',body:JSON.stringify({p_sender_id:String(sender.id),p_recipient_id:recipientId,p_amount:amount})});
   const row=Array.isArray(result)?result[0]:result;
   if(!row||row.sender_balance===undefined||row.recipient_balance===undefined)throw new Error('Tip transaction returned no balances');
   sender.balance=Number(row.sender_balance);recipient.balance=Number(row.recipient_balance);
   audit('gem_tip',String(sender.id),recipientId,{amount});
   return send(res,200,{ok:true,balance:sender.balance,recipientBalance:recipient.balance,amount});
  }catch(e){
   console.error('[tips] Gem tip failed:',e.message);
   if(/rollflip_tip_gems|schema cache|function.*not found|does not exist/i.test(e.message))return send(res,503,{error:'Gem tips need the latest SUPABASE-SETUP.sql migration. Run it in Supabase SQL Editor, then try again.'});
   if(/Insufficient gems/i.test(e.message))return send(res,400,{error:'You do not have enough gems for that tip'});
   return send(res,503,{error:'Could not send the tip. Please try again.'});
  }
 }
 const profileMatch=url.pathname.match(new RegExp('^/api/profile/([0-9]{1,20})$'));
 if(profileMatch&&req.method==='GET'){
  const viewer=userFor(req);if(!viewer)return send(res,401,{error:'Sign in to view player profiles'});
  const targetId=profileMatch[1];let target=db.users[targetId];
  if(!target&&targetId===SITE_OWNER_ID){
   try{
    const response=await fetch('https://users.roblox.com/v1/users/'+encodeURIComponent(targetId),{headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000)});
    if(response.ok){const publicProfile=await response.json();target={id:targetId,username:String(publicProfile.name||publicProfile.displayName||'RollFlip owner'),createdAt:publicProfile.created||null};}
   }catch(e){console.warn('[profile] Roblox owner lookup unavailable:',e.message)}
  }
  if(!target)return send(res,404,{error:'Player not found'});
  let rows=[],persistent=true;
  try{
   rows=await supabase('game_history?select=id,game,result,score,replay,created_at&roblox_id=eq.'+encodeURIComponent(targetId)+'&order=created_at.desc&limit=500')||[];
  }catch(e){
   persistent=false;rows=gameRecords.filter(x=>String(x.robloxId)===targetId).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,60);
   console.warn('[profile] game_history unavailable; using live-process history:',e.message);
  }
  let robloxStatus='Status unavailable';
  try{
   const presenceResponse=await fetch('https://presence.roblox.com/v1/presence/users',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({userIds:[Number(targetId)]}),signal:AbortSignal.timeout(5000)});
   if(presenceResponse.ok){
    const presence=(await presenceResponse.json())?.userPresences?.[0],kind=Number(presence?.userPresenceType);
    robloxStatus=kind===0?'Offline':kind===1?'Online':kind===2?'In a game':kind===3?'In Roblox Studio':'Status unavailable';
   }
  }catch(e){console.warn('[profile] Roblox presence unavailable:',e.message)}
  const games=rows.map(x=>({id:x.id,game:x.game,result:x.result,score:Number(x.score)||0,replay:x.replay||{},at:x.created_at||x.createdAt}));
  const wins=games.filter(x=>x.result==='win').length,losses=games.filter(x=>x.result==='loss').length;
  let run=0,bestStreak=0;for(const g of games.slice().reverse()){if(g.result==='win'){run++;bestStreak=Math.max(bestStreak,run)}else run=0}
  return send(res,200,{profile:{robloxId:targetId,username:target.username,createdAt:target.createdAt||null,robloxStatus,robloxUrl:'https://www.roblox.com/users/'+targetId+'/profile',isOwner:targetId===SITE_OWNER_ID,canTip:!!db.users[targetId]&&targetId===SITE_OWNER_ID},stats:{played:wins+losses,wins,losses,winRate:wins+losses?Math.round(wins/(wins+losses)*100):0,bestStreak},games,persistent});
 }
 if(req.method==='POST'&&url.pathname==='/api/games/result'){
  const u=userFor(req);if(!u)return send(res,401,{error:'Sign in to save game results'});
  const b=await body(req),game=String(b.game||''),result=b.won===true?'win':'loss';
  if(!['coinflip','dice','upgrader'].includes(game))return send(res,400,{error:'Unsupported game type'});
  const score=Number(b.score)||0;if(!Number.isFinite(score)||score<0||score>100000)return send(res,400,{error:'Invalid result score'});
  const replay=b.replay&&typeof b.replay==='object'&&!Array.isArray(b.replay)?b.replay:{};
  if(JSON.stringify(replay).length>12000)return send(res,413,{error:'Replay data is too large'});
  const row={robloxId:String(u.id),username:u.username,game,result,score,replay,createdAt:new Date().toISOString()};
  try{
   const saved=await supabase('game_history',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({roblox_id:row.robloxId,username:row.username,game:row.game,result:row.result,score:row.score,replay:row.replay})});
   row.id=saved?.[0]?.id||null;row.createdAt=saved?.[0]?.created_at||row.createdAt;
   return send(res,201,{saved:true,persistent:true,game:{id:row.id,game:row.game,result:row.result,score:row.score,replay:row.replay,at:row.createdAt}});
  }catch(e){
   row.id='session-'+Date.now()+'-'+crypto.randomBytes(3).toString('hex');gameRecords.push(row);if(gameRecords.length>1000)gameRecords=gameRecords.slice(-1000);
   console.warn('[games] game_history unavailable; keeping this result for current server session:',e.message);
   return send(res,201,{saved:true,persistent:false,game:{id:row.id,game:row.game,result:row.result,score:row.score,replay:row.replay,at:row.createdAt}});
  }
 }
 if(url.pathname==='/api/chat'){
  if(req.method==='GET'){
   try{
    const rows=await supabase('chat_messages?select=id,roblox_id,username,message,created_at&order=created_at.desc&limit=80')||[];
    return send(res,200,{persistent:true,messages:rows.reverse().map(x=>({id:x.id,robloxId:x.roblox_id,username:x.username,text:x.message,at:x.created_at}))});
   }catch(e){
    console.warn('[chat] chat_messages table unavailable; showing live-process messages:',e.message);
    return send(res,200,{persistent:false,messages:chatMessages.slice(-80)});
   }
  }
  if(req.method==='POST'){
   const u=userFor(req);if(!u)return send(res,401,{error:'Sign in to send a chat message'});
   if(u.muted)return send(res,403,{error:u.muteReason||'You are muted'});
   const now=Date.now(),last=chatRate.get(String(u.id))||0;if(now-last<3000)return send(res,429,{error:'Please wait before sending another message',retryAfterMs:3000-(now-last)});
   const b=await body(req),text=String(b.text||'').trim();if(!text||text.length>240)return send(res,400,{error:'Message must be 1–240 characters'});
   if(containsBlockedChatWord(text))return send(res,400,{error:'That message contains language blocked by chat moderation.'});
   chatRate.set(String(u.id),now);
   try{
    const saved=await supabase('chat_messages',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({roblox_id:String(u.id),username:u.username,message:text})});
    const row=saved?.[0]||{};const msg={id:row.id||++chatSequence,robloxId:String(u.id),username:u.username,text,at:row.created_at||new Date().toISOString()};
    return send(res,201,{persistent:true,message:msg});
   }catch(e){
    console.warn('[chat] chat_messages table unavailable; retaining message in current process:',e.message);
    const msg={id:++chatSequence,robloxId:String(u.id),username:u.username,text,at:new Date().toISOString()};chatMessages.push(msg);if(chatMessages.length>200)chatMessages=chatMessages.slice(-200);
    return send(res,201,{persistent:false,message:msg});
   }
  }
 }
 if(req.method==='POST'&&url.pathname==='/api/me/logout'){sessions.delete(bearer(req));return send(res,200,{ok:true})}
 if(url.pathname.startsWith('/api/me')){
  const u=userFor(req);if(!u)return send(res,401,{error:'Please sign in again'});if(u.banned)return send(res,403,{banned:true,error:'Account banned',banReason:u.banReason});
  if(req.method==='GET'&&url.pathname==='/api/me')return send(res,200,{username:u.username,balance:u.balance,inventory:u.inventory,muted:u.muted});
 }
 if(req.method==='POST'&&url.pathname==='/api/admin/login'){
  const b=await body(req);
  const accountId=sessions.get(String(b.accountToken||''));
  const ownerIds=new Set(['12068706175',...(process.env.OWNER_ROBLOX_IDS||'').split(',').map(x=>x.trim()).filter(Boolean)]);
  const passwordOK=!!OWNER_PASSWORD&&(()=>{const supplied=Buffer.from(String(b.password||'')),expected=Buffer.from(OWNER_PASSWORD);return supplied.length===expected.length&&crypto.timingSafeEqual(supplied,expected)})();
  if(accountId&&ownerIds.has(String(accountId))||passwordOK){
   const token=crypto.randomBytes(32).toString('hex');adminSessions.set(token,true);return send(res,200,{token});
  }
  if(!OWNER_PASSWORD&&!accountId)return send(res,401,{error:'Sign in with the verified owner Roblox account or configure OWNER_PASSWORD'});
  return send(res,401,{error:'Owner access denied'});
 }
 if(url.pathname.startsWith('/api/admin/')){
  if(!adminFor(req))return send(res,401,{error:'Owner login required'});
  if(!adminFor(req))return send(res,401,{error:'Owner login required'});
  if(req.method==='GET'&&url.pathname==='/api/admin/site-launch'){
   try{return send(res,200,await getSiteLaunchControl(true))}
   catch(e){console.error('[owner] Site launch status failed:',e.message);return send(res,503,{error:e.message})}
  }
  if(req.method==='POST'&&url.pathname==='/api/admin/site-launch'){
   const b=await body(req);if(typeof b.approved!=='boolean')return send(res,400,{error:'Set approved to true or false.'});
   try{
    const current=await getSiteLaunchControl(true);
    if(b.approved&&!current.expired)return send(res,409,{error:'The seven-day countdown has not finished yet. Release approval becomes available after '+current.deadlineAt+'.'});
    const now=new Date().toISOString();
    const saved=await supabase('upgrader_tax_settings?id=eq.1',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({site_release_approved:b.approved,site_release_approved_at:b.approved?now:null,site_release_approved_by:b.approved?String(SITE_OWNER_ID):null,updated_by:String(SITE_OWNER_ID),updated_at:now})});
    if(!saved?.length)return send(res,503,{error:'The site settings row is missing. Run SITE-LAUNCH-MIGRATION.sql in Supabase.'});
    siteLaunchCache={expiresAt:0,value:null};
    const updated=await getSiteLaunchControl(true);
    audit('site_release_approval','owner','site',{approved:b.approved,approvedAt:b.approved?now:null});
    return send(res,200,updated);
   }catch(e){console.error('[owner] Site release update failed:',e.message);return send(res,503,{error:e.message||'Could not update site release approval.'})}
  }
  if(req.method==='GET'&&url.pathname==='/api/admin/upgrader/dial-position'){
   try{
    const rows=await supabase('upgrader_tax_settings?select=win_zone_offset&id=eq.1&limit=1');
    return send(res,200,{offsetDegrees:Number(rows?.[0]?.win_zone_offset)||0});
   }catch(e){console.error('[owner] Dial position read failed:',e.message);return send(res,503,{error:'Could not load the Upgrader dial position. Run the win-zone SQL migration.'})}
  }
  if(req.method==='POST'&&url.pathname==='/api/admin/upgrader/dial-position'){
   const b=await body(req),offset=Number(b.offsetDegrees);
   if(!Number.isInteger(offset)||offset<0||offset>359)return send(res,400,{error:'Dial position must be a whole number from 0 to 359 degrees.'});
   try{
    const saved=await supabase('upgrader_tax_settings?id=eq.1',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({win_zone_offset:offset,updated_by:String(SITE_OWNER_ID),updated_at:new Date().toISOString()})});
    if(!saved?.length)return send(res,503,{error:'Upgrader settings row is missing. Run the latest SUPABASE-SETUP.sql.'});
    audit('upgrader_dial_position','owner','upgrader',{offsetDegrees:offset});
    return send(res,200,{offsetDegrees:Number(saved[0].win_zone_offset)||0});
   }catch(e){console.error('[owner] Dial position save failed:',e.message);return send(res,503,{error:'Could not save the Upgrader dial position. Run the win-zone SQL migration.'})}
  }
  if(req.method==='GET'&&url.pathname==='/api/admin/upgrader/tax'){
   try{
    const settings=await supabase('upgrader_tax_settings?select=tax_percent,owner_roblox_id,updated_at&id=eq.1&limit=1');
    const events=await supabase('upgrader_tax_events?select=id,player_roblox_id,player_username,target_name,target_category,gross_value,tax_percent,tax_amount,net_value,created_at&order=created_at.desc&limit=30');
    return send(res,200,{taxPercent:Number(settings?.[0]?.tax_percent)||0,ownerId:String(settings?.[0]?.owner_roblox_id||SITE_OWNER_ID),ownerAccountReady:!!db.users[SITE_OWNER_ID],ownerBalance:Number(db.users[SITE_OWNER_ID]?.balance)||0,updatedAt:settings?.[0]?.updated_at||null,events:events||[]});
   }catch(e){console.error('[owner] Tax settings read failed:',e.message);return send(res,503,{error:'Tax tables are missing. Run the latest SUPABASE-SETUP.sql.'})}
  }
  if(req.method==='POST'&&url.pathname==='/api/admin/upgrader/tax'){
   const b=await body(req),rate=Number(b.taxPercent);
   if(!Number.isFinite(rate)||rate<0||rate>50||Math.round(rate*100)!==rate*100)return send(res,400,{error:'Tax must be between 0 and 50%, with up to two decimal places.'});
   if(rate>0&&!db.users[SITE_OWNER_ID])return send(res,409,{error:'Register and sign in to the main RollFlip site with owner Roblox ID 12068706175 before enabling tax.'});
   try{
    const saved=await supabase('upgrader_tax_settings?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({id:1,tax_percent:rate,owner_roblox_id:SITE_OWNER_ID,updated_by:String(SITE_OWNER_ID),updated_at:new Date().toISOString()})});
    audit('upgrader_tax_settings','owner','upgrader',{taxPercent:rate});
    return send(res,200,{taxPercent:Number(saved?.[0]?.tax_percent??rate),ownerBalance:Number(db.users[SITE_OWNER_ID]?.balance)||0});
   }catch(e){console.error('[owner] Tax settings save failed:',e.message);return send(res,503,{error:'Could not save tax settings. Run the latest SUPABASE-SETUP.sql.'})}
  }
  if(req.method==='POST'&&url.pathname==='/api/admin/upgrader/sync-rap'){
   try{
    const [rows,catalog]=await Promise.all([
     supabase('upgrader_house_stock?select=item_key,item_name,category,value,value_source&category=in.(Gargantuan,Titanic,Huge)'),
     loadPs99Pets()
    ]);
    let updated=0,skipped=0;const changed=[];
    for(const row of rows||[]){
     const pet=catalog.find(x=>x.name.toLowerCase()===String(row.item_name).toLowerCase()&&x.type===row.category);
     if(!pet||!Number.isSafeInteger(Number(pet.rapValue))||Number(pet.rapValue)<1){skipped++;continue}
     const rap=Number(pet.rapValue);
     await supabase('upgrader_house_stock?item_key=eq.'+encodeURIComponent(row.item_key),{
      method:'PATCH',headers:{Prefer:'return=minimal'},
      body:JSON.stringify({value:rap,value_source:'BIG Games RAP',updated_at:new Date().toISOString()})
     });
     updated++;changed.push({name:row.item_name,value:rap});
    }
    audit('upgrader_rap_sync','owner','upgrader_house_stock',{updated,skipped});
    return send(res,200,{updated,skipped,items:changed,source:'BIG Games RAP'});
   }catch(e){console.error('[owner] RAP stock sync failed:',e.message);return send(res,503,{error:'Could not sync pet stock to official RAP. Check the BIG Games feed and Supabase migration.'})}
  }
  if(req.method==='GET'&&url.pathname==='/api/admin/upgrader/house-stock'){
   try{
    const rows=await supabase('upgrader_house_stock?select=item_key,item_name,category,value,quantity,image_url,value_source,updated_at&order=updated_at.desc');
    const order={Gems:0,Gargantuan:1,Titanic:2,Huge:3};
    rows.sort((a,b)=>(order[a.category]??9)-(order[b.category]??9)||Number(b.value)-Number(a.value)||a.item_name.localeCompare(b.item_name));
    return send(res,200,{stock:rows.map(x=>({item_key:x.item_key,name:x.item_name,category:x.category,value:Number(x.value),quantity:Number(x.quantity),image_url:x.image_url,value_source:x.value_source||'Manual',updated_at:x.updated_at}))});
   }catch(e){console.error('[owner] House stock read failed:',e.message);return send(res,503,{error:'House stock table is missing. Run the latest SUPABASE-SETUP.sql.'})}
  }
  if(req.method==='POST'&&url.pathname==='/api/admin/upgrader/house-stock'){
   const b=await body(req);let name=String(b.name||'').trim();let category=String(b.category||'').trim();const value=Number(b.value),quantity=category.toLowerCase()==='gems'?1:Number(b.quantity);
   if(['gems','gargantuan','titanic','huge'].includes(category.toLowerCase()))category=({gems:'Gems',gargantuan:'Gargantuan',titanic:'Titanic',huge:'Huge'})[category.toLowerCase()];
   if(!name||name.length>120||!['Gems','Gargantuan','Titanic','Huge'].includes(category)||!Number.isSafeInteger(value)||value<1||value>Number.MAX_SAFE_INTEGER||!Number.isSafeInteger(quantity)||quantity<0||quantity>1e9)return send(res,400,{error:'Invalid target name, category, value or quantity'});
   let imageUrl='',valueSource='Manual';
   if(category==='Gems'){
    if(name!=='Gems')return send(res,400,{error:'The Gems stock entry must be named Gems'});
    imageUrl='/img/gem.png';
   }else{
    let catalog;try{catalog=await loadPs99Pets()}catch(e){return send(res,503,{error:'The PS99 catalogue is unavailable. Retry after it loads.'})}
    const pet=catalog.find(x=>x.name.toLowerCase()===name.toLowerCase()&&x.type.toLowerCase()===category.toLowerCase());
    if(!pet)return send(res,400,{error:'Could not match this '+category+' to the PS99 catalogue. Refresh the Owner Panel catalogue and select it again.'});
    name=pet.name;category=pet.type;
    imageUrl=String(pet.imageUrl||'');
    if(String(b.valueSource||'')==='BIG Games RAP'){
     const rap=Number(pet.rapValue);
     if(!Number.isSafeInteger(rap)||rap<1)return send(res,409,{error:'This pet has no recorded normal-variant RAP. Enter a manual gem value instead.'});
     if(value!==rap)return send(res,409,{error:'The selected RAP value changed. Refresh the pet catalogue and save again.'});
     valueSource='BIG Games RAP';
    }
   }
   try{
    const existing=await supabase('upgrader_house_stock?select=item_key&category=eq.'+encodeURIComponent(category)+'&item_name=eq.'+encodeURIComponent(name)+'&limit=1');
    const itemKey=existing?.[0]?.item_key||crypto.createHash('md5').update(category+':'+name.toLowerCase()).digest('hex');
    const saved=await supabase('upgrader_house_stock?on_conflict=item_key',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({item_key:itemKey,item_name:name,category,value,quantity,image_url:imageUrl,value_source:valueSource,updated_by:String(sessions.get(bearer(req))||'owner'),updated_at:new Date().toISOString()})});
    const row=saved?.[0]||{item_key:itemKey,item_name:name,category,value,quantity,image_url:imageUrl};
    audit('upgrader_house_stock','owner',itemKey,{name,category,value,quantity});
    return send(res,200,{item:{item_key:row.item_key,name:row.item_name,category:row.category,value:Number(row.value),quantity:Number(row.quantity),image_url:row.image_url,value_source:row.value_source||valueSource,updated_at:row.updated_at}});
   }catch(e){console.error('[owner] House stock save failed:',e.message);if(String(e?.message||e).includes('upgrader_house_stock_category_check')||String(e?.message||e).includes('23514'))return send(res,503,{error:'Supabase still has the old House Stock category restriction. Run UPGRADER-FIX.sql in the Supabase SQL Editor to enable Titanic and Gargantuan stock.'});return send(res,503,{error:'Could not save house stock. Check the latest Supabase migration and Railway logs.'})}
  }
  if(req.method==='GET'&&url.pathname==='/api/admin/upgrader/stock'){
   try{const rows=await supabase('upgrader_stock?select=item_key,label,quantity,updated_at&item_key=eq.upgrade-item&limit=1');return send(res,200,{stock:rows?.[0]||{item_key:'upgrade-item',label:'Upgrade Attempts',quantity:0}})}
   catch(e){return send(res,503,{error:'Upgrade stock table is missing. Run SUPABASE-SETUP.sql.'})}
  }
  if(req.method==='POST'&&url.pathname==='/api/admin/upgrader/stock'){
   const b=await body(req),amount=Number(b.amount);
   if(!Number.isInteger(amount)||amount<1||amount>1000000)return send(res,400,{error:'Enter a whole number from 1 to 1,000,000'});
   try{
    const rows=await supabase('upgrader_stock?select=quantity&item_key=eq.upgrade-item&limit=1');
    const current=Number(rows?.[0]?.quantity)||0,total=current+amount;if(total>100000000)return send(res,400,{error:'Stock limit reached'});
    const saved=await supabase('upgrader_stock?on_conflict=item_key',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({item_key:'upgrade-item',label:'Upgrade Attempts',quantity:total,updated_by:'owner',updated_at:new Date().toISOString()})});
    audit('upgrader_restock','owner','upgrade-item',{added:amount,total});
    return send(res,200,{stock:saved?.[0]||{item_key:'upgrade-item',label:'Upgrade Attempts',quantity:total}});
   }catch(e){console.error('[owner] Restock failed:',e.message);return send(res,503,{error:'Could not restock. Check the upgrader_stock table migration.'})}
  }
  if(req.method==='POST'&&url.pathname==='/api/admin/inventory/clear-all'){
   const count=Object.keys(db.users).length;
   try{
    await supabase('users?roblox_id=not.is.null',{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({inventory:[]})});
    for(const u of Object.values(db.users))u.inventory=[];
    audit('inventory_clear_all','owner','all-users',{users:count});
    return send(res,200,{cleared:count});
   }catch(e){console.error('[owner] Inventory clear failed:',e.message);return send(res,503,{error:'Could not clear all inventories'})}
  }
  if(req.method==='GET'&&url.pathname==='/api/admin/users'){if(!dbReady)return send(res,503,{error:'Database is not ready yet'});for(const u of Object.values(db.users))refreshUserRestrictions(u);return send(res,200,{users:Object.values(db.users).map(u=>({...u})),audit:db.audit.slice(0,100)})}
  const m=url.pathname.match(/^\/api\/admin\/users\/([0-9]+)$/);if(m&&req.method==='PATCH'){
   const u=db.users[m[1]];if(!u)return send(res,404,{error:'User not found'});const b=await body(req),changes={};
   if(b.balance!==undefined){const n=Number(b.balance);if(!Number.isFinite(n)||n<0||n>1e12)return send(res,400,{error:'Invalid balance'});u.balance=n;changes.balance=n}
   if(b.inventory!==undefined){
    if(!Array.isArray(b.inventory)||b.inventory.length>500)return send(res,400,{error:'Inventory must be an array (max 500 items)'});
    const checked=[];
    for(const item of b.inventory){
     if(!item||typeof item.name!=='string'||!item.name.trim()||item.name.length>120)return send(res,400,{error:'Each inventory item needs a valid name'});
     const value=Number(item.val??item.value??0);if(!Number.isFinite(value)||value<0||value>1e12)return send(res,400,{error:'Each pet needs a valid non-negative gem value'});
     checked.push({...item,id:String(item.id||crypto.randomUUID()),name:item.name.trim(),val:value});
    }
    u.inventory=checked;changes.inventoryCount=u.inventory.length;
   }
   for(const key of ['banned','muted'])if(b[key]!==undefined){u[key]=!!b[key];changes[key]=u[key]}
   for(const key of ['banReason','muteReason','kickReason'])if(b[key]!==undefined){u[key]=String(b[key]).slice(0,300);changes[key]=u[key]}
   for(const [input,field] of [['banUntil','banUntil'],['muteUntil','muteUntil'],['kickUntil','kickUntil']]){
    if(b[input]!==undefined){
     const raw=b[input],value=raw===null||raw===''?null:String(raw),time=value?Date.parse(value):NaN;
     if(value&&(!Number.isFinite(time)||time<=Date.now()))return send(res,400,{error:input+' must be a future ISO date or null'});
     u[field]=value;changes[input]=value;
    }
   }
   if(b.banned===false){u.banUntil=null;u.banReason='';changes.banUntil=null}
   if(b.muted===false){u.muteUntil=null;u.muteReason='';changes.muteUntil=null}
   if(b.kickUntil!==undefined&&u.kickUntil){for(const [token,id] of sessions)if(String(id)===String(u.id))sessions.delete(token)}
   try{await persistUser(u)}catch(e){console.error('[supabase] Admin update failed:',e.message);return send(res,503,{error:'Could not save user changes'})}
   audit('user_update','owner',u.id,changes);return send(res,200,{user:u});
  }
 }
 return send(res,404,{error:'API route not found'});
}
const TYPES={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.webp':'image/webp'};
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if((req.method==='GET'||req.method==='HEAD')&&url.pathname==='/healthz')return send(res,200,{ok:true,service:'rollflip',status:'ready'});
 if(url.pathname.startsWith('/api/')){try{return await api(req,res,url)}catch(e){console.error('[api error]',e);if(!res.headersSent)return send(res,500,{error:'Server error'});res.destroy();return}}
 let pathname;try{pathname=decodeURIComponent(url.pathname)}catch{return send(res,400,{error:'Bad path'})}
 if(pathname==='/')pathname='/index.html';if(pathname==='/owner')pathname='/owner.html';

 if(pathname==='/')pathname='/index.html';if(pathname==='/owner')pathname='/owner.html';
 if(pathname!=='/owner.html'&&pathname!=='/launch-locked.html'){
  try{const launch=await getSiteLaunchControl();if(launch.locked)return sendLaunchLock(res,423)}
  catch(e){console.error('[launch] Public site blocked until launch controls are configured:',e.message);return sendLaunchLock(res,503)}
 }
 const file=path.resolve(ROOT,'.'+pathname);if(!file.startsWith(ROOT+path.sep))return send(res,403,{error:'Forbidden'});
 fs.stat(file,(err,st)=>{if(err||!st.isFile()){res.writeHead(404);return res.end('Not found')}res.writeHead(200,{'Content-Type':TYPES[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});if(req.method==='HEAD')return res.end();fs.createReadStream(file).on('error',e=>{console.error('[static file error]',e);if(!res.headersSent)res.writeHead(500);res.end()}).pipe(res)})
});
server.requestTimeout=30000;server.headersTimeout=35000;server.keepAliveTimeout=5000;
server.on('error',err=>{console.error('[startup/server error]',err);process.exitCode=1});
async function connectDatabaseWithRetry(){
 let attempt=0;
 while(!dbReady){
  try{
   await initDatabase();dbReady=true;dbInitError='';
   console.log('[startup] Supabase database ready');
  }catch(err){
   dbInitError=err.message;attempt++;
   const delay=Math.min(60000,5000*Math.pow(2,Math.min(attempt-1,4)));
   console.error(`[startup] Supabase initialization failed (attempt ${attempt}); retrying in ${Math.round(delay/1000)}s:`,err.message);
   await new Promise(resolve=>setTimeout(resolve,delay));
  }
 }
}
server.listen(PORT,HOST,()=>{
 console.log(`ROLLFLIP_READY host=${HOST} port=${PORT} node=${process.version}`);
 connectDatabaseWithRetry();
});
