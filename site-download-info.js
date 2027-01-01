import {APK_RELEASE} from './apk-release.js?v=20270102c';
const label=document.getElementById('androidReleaseLabel');
if(label) label.textContent='Version '+APK_RELEASE.version+' · build '+APK_RELEASE.build;
