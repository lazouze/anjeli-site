export const platformFields=['ios_active_30d','android_active_30d','both_active_30d','unique_active_30d','ios_first_open','android_first_open','android_download_clicks','android_apk_first_open','android_play_first_open','android_unknown_first_open'];
const required=['ios_active_30d','android_active_30d','both_active_30d','unique_active_30d','android_download_clicks'];
const count=v=>Number.isSafeInteger(v)&&v>=0;
export const metricText=(v,format)=>typeof v==='number'&&Number.isFinite(v)&&v>=0?format(v):'—';
export function validPlatformMetrics(d){
 return !!d&&required.every(k=>count(d[k]))&&platformFields.every(k=>required.includes(k)||d[k]===null||count(d[k]))
 &&d.both_active_30d<=Math.min(d.ios_active_30d,d.android_active_30d)
 &&d.unique_active_30d===d.ios_active_30d+d.android_active_30d-d.both_active_30d;
}
export function renderPlatforms(d,element,format){
 const valid=validPlatformMetrics(d);
 for(const key of platformFields)element(key).textContent=valid?metricText(d[key],format):'—';
 return !!valid;
}
