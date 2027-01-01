import {APK_RELEASE} from './apk-release.js?v=20270101c';
const label=document.getElementById('androidReleaseLabel');
if(label) label.textContent='Android : version '+APK_RELEASE.version+' · build '+APK_RELEASE.build+' (bêta APK).';
