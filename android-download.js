import {API,KEY} from './pilotage/config.js';
import {APK_RELEASE} from './apk-release.js?v=20270101b';
const button=document.getElementById('download'),status=document.getElementById('downloadStatus');
const version=document.getElementById('apkVersion');
if(version)version.textContent='Version '+APK_RELEASE.version+' · Build '+APK_RELEASE.build+' · APK bêta ('+APK_RELEASE.size+').';
button.href=APK_RELEASE.url;
let busy=false;
button.addEventListener('click',async e=>{
 if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
 e.preventDefault();if(busy)return;busy=true;button.setAttribute('aria-disabled','true');status.textContent='Ouverture du téléchargement…';
 try{
  await fetch(API+'/rest/v1/rpc/anjeli_distribution_event_v1',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({p_event:crypto.randomUUID(),p_kind:'download_click',p_platform:'android'}),signal:AbortSignal.timeout(2000),credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'});
 }catch{}finally{window.location.assign(button.href);}
});
