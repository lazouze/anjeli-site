export const platformFields=["ios_active_30d","android_active_30d","both_active_30d","unique_active_30d","ios_first_open","android_first_open","android_download_clicks"];
export function validPlatformMetrics(d){
 return d&&platformFields.every(k=>Number.isSafeInteger(d[k])&&d[k]>=0)
 &&d.both_active_30d<=Math.min(d.ios_active_30d,d.android_active_30d)
 &&d.unique_active_30d===d.ios_active_30d+d.android_active_30d-d.both_active_30d;
}
export function renderPlatforms(d,element,format){
 const valid=validPlatformMetrics(d);
 for(const key of platformFields)element(key).textContent=valid?format(d[key]):'—';
 return !!valid;
}
