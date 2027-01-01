import {API,KEY} from './config.js';
import {platformFields,renderPlatforms,metricText} from './platform-metrics.js?v=20270101b';
import {APK_RELEASE} from '../apk-release.js?v=20270101b';
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('fr-FR');
const date=v=>new Date(v.length===10?v+'T12:00:00':v).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'});
const localTime=v=>new Date(v).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const toNum=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:0;
const displayCount=v=>metricText(v,n=>fmt.format(n));
let platformData=null,platformSeq=0;
let session=null,data=null,days=30,filter='all',busy=false,epoch=0;
function error(el,msg){el.hidden=!msg;el.textContent=msg||'';}
async function req(path,body,token,method='POST'){
 const headers={apikey:KEY,'Content-Type':'application/json'};if(token)headers.Authorization='Bearer '+token;
 const r=await fetch(API+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});
 let obj=null;try{obj=await r.json()}catch{}
 if(!r.ok){const e=new Error('Connexion impossible');e.status=r.status;throw e;}return obj;
}
// Persist only the rotating Supabase refresh token, never the password or dashboard data.
const SESSION_KEY='anjeli-pilotage-tab-refresh-v1',PERSIST_KEY='anjeli-pilotage-device-v2';
const DEVICE_TTL=30*24*60*60*1000;
let refreshToken=null,deviceId=null,deviceExpires=0,rememberSession=false;
function readDevice(){
 try{const r=JSON.parse(localStorage.getItem(PERSIST_KEY)||'null');
  if(r&&typeof r.token==='string'&&typeof r.id==='string'&&Number.isFinite(r.expires)&&r.expires>Date.now())return r;
  if(r)localStorage.removeItem(PERSIST_KEY);
 }catch{}return null;
}
function clearTab(){try{sessionStorage.removeItem(SESSION_KEY)}catch{}}
function forgetSession(){
 if(deviceId){try{const r=JSON.parse(localStorage.getItem(PERSIST_KEY)||'null');if(r?.id===deviceId)localStorage.removeItem(PERSIST_KEY)}catch{}}
 refreshToken=null;deviceId=null;deviceExpires=0;rememberSession=false;clearTab();
}
function saveSession(token){
 refreshToken=token;
 if(rememberSession&&deviceId&&deviceExpires>Date.now()){
  try{localStorage.setItem(PERSIST_KEY,JSON.stringify({id:deviceId,expires:deviceExpires,token}));clearTab();return}catch{}
  rememberSession=false;deviceId=null;deviceExpires=0;
 }
 try{sessionStorage.setItem(SESSION_KEY,token)}catch{}
}
function authError(message,status){const e=new Error(message);e.status=status;return e;}
function withAuthLock(fn){return navigator.locks?.request?navigator.locks.request('anjeli-pilotage-auth-device',fn):fn();}
async function sessionRequest(action,body={},token){
 return withAuthLock(async()=>{
  if(action==='logout'){try{if(token)await req('/auth/v1/logout?scope=local',{},token);}finally{forgetSession()}return {}}
  const login=action==='login';
  if(login){forgetSession();}
  else {
   const saved=readDevice();
   if(deviceId&&(!saved||saved.id!==deviceId))throw authError('Session expirée',401);
   if(saved&&(!refreshToken||deviceId===saved.id)){deviceId=saved.id;deviceExpires=saved.expires;rememberSession=true;refreshToken=saved.token;}
   if(!refreshToken){try{refreshToken=sessionStorage.getItem(SESSION_KEY)}catch{}}
   if(!refreshToken)throw authError('Session absente',401);
  }
  let s;
  try{s=await req('/auth/v1/token?grant_type='+(login?'password':'refresh_token'),login?{email:body.email,password:body.password}:{refresh_token:refreshToken});}
  catch(e){if([400,401,403].includes(e.status))forgetSession();throw e}
  if(!s?.access_token||!s?.refresh_token)throw new Error('Session invalide');
  // A refresh rotates a previously authorized token. Preserve the replacement even on temporary RPC outages.
  if(!login)saveSession(s.refresh_token);
  try{
   const dashboard=await req('/rest/v1/rpc/anjeli_owner_dashboard_v1',{},s.access_token);
   if(login){
    // Persist only after the server has confirmed the owner role.
    rememberSession=body.remember===true;
    if(rememberSession){deviceId=crypto.randomUUID();deviceExpires=Date.now()+DEVICE_TTL;}
    else {try{localStorage.removeItem(PERSIST_KEY)}catch{}}
    saveSession(s.refresh_token);
   }
   return {access_token:s.access_token,expires_at:s.expires_at||Math.floor(Date.now()/1000)+(s.expires_in||3600),dashboard};
  }catch(e){if([400,401,403].includes(e.status)||login){try{await req('/auth/v1/logout?scope=local',{},s.access_token)}catch{}forgetSession();if([400,401,403].includes(e.status))e.status=403}throw e}
 });
}
// An explicit sign-out or a different login in another tab also locks this tab.
window.addEventListener('storage',e=>{
 if(e.key!==PERSIST_KEY||!session||!deviceId)return;
 const r=readDevice();if(!r||r.id!==deviceId)showLogin('Session fermée dans un autre onglet.');
});
function applySession(s){
 session={access_token:s.access_token,expires_at:s.expires_at};render(s.dashboard);
 $('login').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;document.body.classList.remove('locked');
 $('password').value='';void loadApple(session,epoch);void loadGoogle(session,epoch);void loadPlatforms(session,epoch);if(activeTab==='users')void loadUsers();
}
async function load(s){return req('/rest/v1/rpc/anjeli_owner_dashboard_v1',{},s.access_token);}
function showLogin(msg=''){forgetSession();resetUsers();activateTab('overview',false);document.body.classList.add('locked');epoch++;resetApple();resetGoogle();resetPlatforms();session=null;data=null;busy=false;$('dashboard').hidden=true;$('logout').hidden=true;$('login').hidden=false;$('password').value='';error($('loginError'),msg);$('messages').replaceChildren();$('chart').replaceChildren();$('kinds').replaceChildren();for(const id of ['accounts','new_30d','active_30d','feedback_count','confirmed','garages','vehicles','documents','entries','files','bytes','obd_users','obd_votes','periodReg','periodFeedback','periodObd','firstDay','lastDay'])$(id).textContent='—';$('updated').textContent='Connexion aux données…';}
function resetPlatforms(){
 platformData=null;platformSeq++;renderPlatforms(null,$,n=>fmt.format(n));$('platformStatus').textContent='Connexion…';
}
async function loadPlatforms(s,e){
 const seq=++platformSeq;
 try{
  const d=await req('/rest/v1/rpc/anjeli_owner_platforms_v2',{},s.access_token);
  if(e!==epoch||seq!==platformSeq||!session)return;
  if(!renderPlatforms(d,$,n=>fmt.format(n)))throw new Error('Données invalides');
  platformData=d;$('platformStatus').textContent='Supabase · actualisé';
 }catch(err){
  if(e!==epoch||seq!==platformSeq||!session)return;
  platformData=null;renderPlatforms(null,$,n=>fmt.format(n));$('platformStatus').textContent='Données indisponibles';
 }
}
function size(b){if(typeof b!=='number'||!Number.isFinite(b)||b<0)return '—';return b>=1e9?fmt.format(Math.round(b/1e7)/100)+' Go':fmt.format(Math.round(b/1e4)/100)+' Mo'}
function elem(tag,cls,txt){let e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;}
function render(d){
 if(!d||!Array.isArray(d.trend)||!Array.isArray(d.feedback))throw new Error('Réponse non valide');
 data=d;for(const id of ['accounts','new_30d','active_30d','feedback_count','garages','vehicles','documents','entries','files','obd_users','obd_votes'])$(id).textContent=displayCount(d[id]);
 $('confirmed').textContent=displayCount(d.confirmed)+' adresses confirmées';$('bytes').textContent=size(d.bytes);
 $('updated').textContent='Actualisé le '+localTime(d.generated_at);error($('dashError'),'');
 const labels={document:'Documents',intervention:'Interventions',reminder:'Échéances',trip:'Trajets',fuel:'Carburant',expense:'Dépenses'};
 $('kinds').replaceChildren();for(const k of d.entry_kinds||[]){const row=elem('div','break-row');row.append(elem('span','',labels[k.kind]||k.kind));const track=elem('div','track'),bar=elem('i');bar.style.width=Math.max(0,Math.min(100,toNum(k.count)/Math.max(1,toNum(d.entries))*100))+'%';track.append(bar);row.append(track,elem('strong','',displayCount(k.count)));$('kinds').append(row);}
 renderChart();renderMessages();
}
function renderChart(){
 if(!data)return;const t=data.trend.slice(-days),max=Math.max(1,...t.map(x=>toNum(x.registrations)+toNum(x.feedback)+toNum(x.obd)));
 for(const [id,k] of [['periodReg','registrations'],['periodFeedback','feedback'],['periodObd','obd']])$(id).textContent=t.length&&t.every(x=>typeof x[k]==='number'&&Number.isFinite(x[k]))?displayCount(t.reduce((sum,x)=>sum+x[k],0)):'—';
 $('chart').replaceChildren();for(const x of t){const button=elem('button','bar');button.type='button';const label=date(x.date)+' · '+displayCount(x.registrations)+' inscription(s), '+displayCount(x.feedback)+' retour(s), '+displayCount(x.obd)+' vote(s) OBD';button.title=label;button.setAttribute('aria-label',label);button.addEventListener('click',()=>$('chartInfo').textContent=label);for(const [k,c] of [['registrations','aqua-dot'],['feedback','gold-dot'],['obd','purple-dot']]){const i=elem('i',c);i.style.height=100*toNum(x[k])/max+'%';button.append(i);}$('chart').append(button);}
 $('firstDay').textContent=t.length?date(t[0].date):'—';$('lastDay').textContent=t.length?date(t.at(-1).date):'—';$('chartInfo').textContent='Sélectionne un jour pour le détail.';
}
function renderMessages(){
 if(!data)return;$('messages').replaceChildren();const list=data.feedback.filter(m=>filter==='all'||(filter==='obd'?m.obd:!m.obd));if(!list.length){$('messages').append(elem('div','empty','Aucun message dans cette catégorie.'));return;}
 for(const m of list){const card=elem('article','message');const meta=elem('div','message-meta');meta.append(elem('span','message-kind',m.obd?'Intérêt OBD':m.kind||'Retour'),elem('span','',localTime(m.date)));card.append(meta,elem('p','',m.message||'Sans message'));const foot=elem('p','hint',[m.screen,m.version].filter(Boolean).join(' · '));card.append(foot);$('messages').append(card);}
}
$('loginForm').addEventListener('submit',async e=>{
 e.preventDefault();const button=$('signIn');button.disabled=true;error($('loginError'),'');
 try{applySession(await sessionRequest('login',{email:$('email').value.trim(),password:$('password').value,remember:$('remember').checked}));}
 catch(e){showLogin(e.status===403?'Ce compte n’a pas accès au pilotage administrateur.':e.status===400||e.status===401?'Identifiants incorrects ou adresse non confirmée.':'Connexion indisponible. Réessaie dans un instant.');}
 finally{button.disabled=false;}
});
async function refresh(){
 if(!session||busy)return;if(deviceId&&(!readDevice()||deviceExpires<=Date.now())){try{await sessionRequest('logout',{},session.access_token)}catch{}showLogin('Session expirée. Connecte-toi de nouveau.');return;}busy=true;const e=epoch;$('refresh').disabled=true;$('logout').disabled=true;
 try{
  let d;if(session.expires_at*1000<Date.now()+30000){const s=await sessionRequest('refresh');if(e!==epoch)return;applySession(s);return;}
  try{d=await load(session)}catch(err){if(err.status!==401)throw err;const s=await sessionRequest('refresh');if(e===epoch)applySession(s);return;}
  if(e!==epoch)return;render(d);void loadApple(session,e);void loadGoogle(session,e);void loadPlatforms(session,e);if(activeTab==='users')void loadUsers();
 }catch(err){if(e!==epoch)return;if([400,401,403].includes(err.status))showLogin('Session expirée. Connecte-toi de nouveau.');else error($('dashError'),'Actualisation impossible. Les chiffres précédents peuvent être périmés.');}
 finally{if(e===epoch)busy=false;$('refresh').disabled=false;$('logout').disabled=false;}
}
$('logout').addEventListener('click',async()=>{
 if(busy)return;busy=true;$('logout').disabled=true;
 try{await sessionRequest('logout',{},session?.access_token);}catch{}finally{showLogin();busy=false;$('logout').disabled=false;}
});
$('refresh').addEventListener('click',()=>{googleLastTry=0;void refresh();});setInterval(()=>{if(!document.hidden)refresh()},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
document.querySelectorAll('[data-days]').forEach(b=>b.addEventListener('click',()=>{days=Number(b.dataset.days);document.querySelectorAll('[data-days]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderChart();}));
document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderMessages();}));
$('export').addEventListener('click',()=>{if(!data)return;const columns=['accounts','confirmed','new_30d','active_30d','garages','vehicles','entries','documents','files','bytes','obd_votes','obd_users','feedback_count'];const csv='\ufeffIndicateur;Valeur\n'+columns.map(k=>k+';'+(typeof data[k]==='number'?data[k]:'')).concat(platformData?platformFields.map(k=>k+';'+(platformData[k]??'')):[]).join('\n')+'\nActualisé;'+localTime(data.generated_at);const link=elem('a');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));link.href=url;link.download='anjeli-pilotage-'+data.generated_at.slice(0,10)+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000)});

const appleIds=['appleBuild','appleInstalls','appleSessions','appleTesters','appleCrashes','appleFeedback'];
function resetApple(){for(const id of appleIds)$(id).textContent='—';$('appleStatus').textContent='Connexion…';$('applePeriod').textContent='Les chiffres sont fournis par Apple.';$('appleUpdated').textContent='';$('appleBuilds').replaceChildren();}
let applePendingEpoch=null;
const appleNumber=displayCount;
function renderApple(d){
 if(!d||!Array.isArray(d.builds))throw new Error('Réponse Apple non valide');
 const b=d.builds[0],m=b?.metrics;
 $('appleBuild').textContent=b?[b.version,b.build].filter(Boolean).join(' · '):'—';
 for(const [id,k] of [['appleInstalls','installs'],['appleSessions','sessions'],['appleCrashes','crashes'],['appleFeedback','feedback']])$(id).textContent=appleNumber(m?.[k]);
 $('appleTesters').textContent=appleNumber(d.testers);
 $('appleStatus').textContent=m&&[m.installs,m.sessions,m.crashes,m.feedback].every(v=>typeof v==='number')&&typeof d.testers==='number'?'Connecté':'Données partielles';
 $('applePeriod').textContent=m?'Chiffres Apple déclarés pour la build '+b.build+' · du '+date(m.start)+' au '+date(m.end)+(d.testers===null?' · Testeurs non disponibles.':'')+(m.installs===0?' · 0 signalé par Apple ; ne prouve pas l’absence d’installation.':''):'Pas de métriques disponibles pour la dernière build. Les données absentes ne sont pas comptées comme zéro.';
 $('appleUpdated').textContent='Apple · actualisé le '+localTime(d.generatedAt);
 $('appleBuilds').replaceChildren();
 for(const x of d.builds){const row=elem('div','apple-build-row');const left=elem('div');left.append(elem('strong','',[x.version,'Build '+x.build].filter(Boolean).join(' · ')),elem('small','',x.uploaded?date(x.uploaded):'Date inconnue'));const right=elem('div','apple-build-detail');right.append(elem('strong','',x.metrics?appleNumber(x.metrics.installs)+' install.':'—'),elem('small','',x.metrics?appleNumber(x.metrics.sessions)+' sessions':x.expired?'Expirée':x.metricsStatus==='forbidden'?'Accès restreint':'Données non disponibles'));row.append(left,right);$('appleBuilds').append(row);}
}
async function loadApple(s,e){
 if(e!==epoch||applePendingEpoch===e)return;
 applePendingEpoch=e;
 try{
  const result=await fetch(API+'/functions/v1/pilotage-apple',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:'{}',cache:'no-store',signal:AbortSignal.timeout(60000)});
  const d=await result.json();
  if(e!==epoch||!session)return;
  if(result.ok){renderApple(d);return;}
  for(const id of appleIds)$(id).textContent='—';$('appleBuilds').replaceChildren();$('appleUpdated').textContent='';
  $('appleStatus').textContent=d.error==='apple_credentials_missing'?'Clé Apple à configurer':'Indisponible';
  $('applePeriod').textContent=d.error==='apple_credentials_missing'?'Le connecteur Supabase est installé. Il attend les identifiants API App Store Connect.':d.error==='administrator_required'?'Accès réservé à l’administrateur.':d.appleStatus===401||d.appleStatus===403?'Apple refuse la clé ou ses autorisations. Consulte App Store Connect.':'Impossible d’actualiser Apple. Les éventuels chiffres précédents peuvent être périmés.';
 }catch{if(e===epoch){for(const id of appleIds)$(id).textContent='—';$('appleBuilds').replaceChildren();$('appleUpdated').textContent='';$('appleStatus').textContent='Indisponible';$('applePeriod').textContent='Connexion temporairement indisponible. Réessaie avec Actualiser.';}}
 finally{if(applePendingEpoch===e)applePendingEpoch=null}
}


let googlePendingEpoch=null,googleLastTry=0;
const googleIds=['googleBuild','googleInstalls','googleActive','googleTesters','googleCrash','googleDate'];
function resetGoogle(){
 googleLastTry=0;googlePendingEpoch=null;
 if(!$('googleStatus'))return;
 for(const id of googleIds)$(id).textContent='—';
 $('googleStatus').textContent='Connexion…';$('googlePeriod').textContent='Connexion aux statistiques Google Play.';$('googleUpdated').textContent='';$('googleBuilds').replaceChildren();
}
function renderGoogle(d){
 if(!d||!Array.isArray(d.releases))throw new Error('Données Google non valides');
 $('googleStatus').textContent=d.partial||!d.installs||!d.vitals?'Données partielles':'Connecté';
 const latest=d.releases[0],v=d.vitals,t=d.testerVitals,i=d.installs;
 $('googleBuild').textContent=latest?latest.build:'—';
 $('googleInstalls').textContent=appleNumber(i?.installs);
 $('googleActive').textContent=appleNumber(v?.active);
 $('googleTesters').textContent=appleNumber(t?.active);
 $('googleCrash').textContent=typeof v?.crashRate==='number'?new Intl.NumberFormat('fr-FR',{style:'percent',maximumFractionDigits:2}).format(v.crashRate):'—';
 $('googleDate').textContent=v?.date?date(v.date):'—';
 let details=[];if(i?.date)details.push('Installations : '+date(i.date));else details.push(d.sources?.installs==='permission_denied'?'Rapport : accès refusé':d.reportsConfigured?'Rapport d’installations non disponible':'Rapport mensuel non configuré / pas encore disponible dans Play Console');
 if(v?.date)details.push('Activité : '+date(v.date)+' (utilisateurs arrondis)');else details.push('Activité non disponible');
 if(t?.date)details.push('Testeurs actifs : '+date(t.date));
 $('googlePeriod').textContent=details.join(' · ');
 $('googleUpdated').textContent='Google Play · consulté le '+localTime(d.generatedAt);
 $('googleBuilds').replaceChildren();
 for(const x of d.releases){const row=elem('div','apple-build-row'),left=elem('div'),right=elem('div','apple-build-detail');left.append(elem('strong','',[x.release,'Build '+x.build].filter(Boolean).join(' · ')),elem('small','',x.track||'Piste non précisée'));row.append(left,right);$('googleBuilds').append(row);}
}
async function loadGoogle(s,e,force=false){
 if(!$('googleStatus')||e!==epoch||googlePendingEpoch===e||(!force&&Date.now()-googleLastTry<300000))return;
 googleLastTry=Date.now();googlePendingEpoch=e;
 try{
  const result=await fetch(API+'/functions/v1/pilotage-google',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+s.access_token,'Content-Type':'application/json'},body:'{}',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(60000)});
  const d=await result.json();if(e!==epoch||!session)return;
  if(result.ok){renderGoogle(d);return;}
  for(const id of googleIds)$(id).textContent='—';$('googleBuilds').replaceChildren();$('googleUpdated').textContent='';
  $('googleStatus').textContent=d.error==='google_credentials_missing'?'Clé Google à configurer':'Indisponible';
  $('googlePeriod').textContent=d.error==='google_credentials_missing'?'Connecteur sécurisé déployé. En attente du compte de service Google Play en lecture seule.':d.error==='administrator_required'?'Accès réservé à l’administrateur.':d.googleStatus===401||d.googleStatus===403?'Google refuse la clé ou ses autorisations.':'Impossible d’actualiser Google Play. Les chiffres précédents peuvent être périmés.';
 }catch{if(e===epoch){for(const id of googleIds)$(id).textContent='—';$('googleBuilds').replaceChildren();$('googleUpdated').textContent='';$('googleStatus').textContent='Indisponible';$('googlePeriod').textContent='Connexion temporairement indisponible. Réessaie avec Actualiser.';}}
 finally{if(googlePendingEpoch===e)googlePendingEpoch=null;}
}

async function restoreSession(){
 $('signIn').disabled=true;
 try{applySession(await sessionRequest('refresh'));}catch(e){if(![400,401,403].includes(e.status))error($('loginError'),'Session indisponible. Tu peux te reconnecter.');}
 finally{$('signIn').disabled=false;}
}
let activeTab='overview',userPage=0,userSeq=0,userTimer=null;
function resetUsers(){
 userSeq++;clearTimeout(userTimer);userPage=0;$('userSearch').value='';$('userStatus').value='all';
 $('usersList').replaceChildren();$('userCount').textContent='';$('usersPage').textContent='1';$('usersPrev').disabled=true;$('usersNext').disabled=true;error($('usersError'),'');
}
function activateTab(tab,fetchUsers=true){
 activeTab=tab;document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
 document.querySelectorAll('[data-view]').forEach(el=>el.hidden=el.dataset.view!==tab);
 if(tab==='users'&&fetchUsers&&session)void loadUsers();
}
function renderUsers(result){
 if(!result||!Array.isArray(result.users)||!Number.isSafeInteger(result.total)||result.total<0)throw new Error('Données indisponibles');
 const total=result.total,pages=Math.max(1,Math.ceil(total/25));
 if(userPage>=pages){userPage=pages-1;void loadUsers();return;}
 $('userCount').textContent=fmt.format(total)+' compte'+(total===1?'':'s');$('usersPage').textContent=(userPage+1)+' / '+pages;
 $('usersPrev').disabled=userPage===0;$('usersNext').disabled=userPage+1>=pages;
 $('usersList').replaceChildren();
 if(!result.users.length){$('usersList').append(elem('div','empty','Aucun compte correspondant.'));return;}
 for(const u of result.users){
  const card=elem('article','user-card'),top=elem('div','user-top'),avatar=elem('span','user-avatar',(u.email||'?').slice(0,1).toUpperCase());
  const identity=elem('div','user-identity');identity.append(elem('strong','user-email',u.email||'Compte sans e-mail'),elem('span','user-badge '+(u.banned?'blocked':u.confirmed?'confirmed':'pending'),u.banned?'Bloqué':u.confirmed?'E-mail confirmé':'À confirmer'));
  top.append(avatar,identity);card.append(top);
  const info=elem('div','user-dates');
  for(const [label,value] of [['Inscription',u.created_at],['Dernière connexion',u.last_sign_in_at]]){
   const item=elem('div');item.append(elem('small','',label),elem('span','',value?localTime(value):'Jamais'));info.append(item);
  }
  card.append(info);
  const stats=elem('div','user-statline');
  for(const [cls,n,label] of [['vehicles',u.vehicles,'véhicule'],['documents',u.documents,'document']]){
   const x=elem('span','user-chip '+cls,displayCount(n)+' '+label+(n===1?'':'s'));stats.append(x);
  }
  if(u.obd)stats.append(elem('span','user-chip obd-chip','Intéressé OBD'));
  card.append(stats);$('usersList').append(card);
 }
}
async function loadUsers(){
 if(!session||activeTab!=='users')return;
 const seq=++userSeq,e=epoch;error($('usersError'),'');$('userCount').textContent='Chargement…';$('usersList').replaceChildren();$('usersPrev').disabled=true;$('usersNext').disabled=true;
 try{
  const result=await req('/rest/v1/rpc/anjeli_owner_users_v1',{p_search:$('userSearch').value.trim(),p_status:$('userStatus').value,p_page:userPage},session.access_token);
  if(e!==epoch||seq!==userSeq||!session)return;renderUsers(result);
 }catch(err){
  if(e!==epoch||seq!==userSeq)return;$('userCount').textContent='';error($('usersError'),'Impossible de charger les comptes. Actualise le tableau de bord.');
 }
}
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>activateTab(b.dataset.tab)));
document.querySelectorAll('[data-open-users]').forEach(b=>{
 const open=()=>{userPage=0;$('userSearch').value='';$('userStatus').value=b.dataset.openUsers;activateTab('users')};
 b.addEventListener('click',open);b.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}});
});
$('userSearch').addEventListener('input',()=>{clearTimeout(userTimer);userSeq++;userPage=0;$('usersList').replaceChildren();userTimer=setTimeout(loadUsers,250)});
$('userStatus').addEventListener('change',()=>{clearTimeout(userTimer);userPage=0;void loadUsers()});
$('usersPrev').addEventListener('click',()=>{if(userPage>0){userPage--;void loadUsers()}});
$('usersNext').addEventListener('click',()=>{userPage++;void loadUsers()});
$('apkBuild').textContent=APK_RELEASE.build?String(APK_RELEASE.build):'—';
void restoreSession();
