import {getHostedFirebaseConfig} from './hosting-config.mjs';
const local=['localhost','127.0.0.1'].includes(location.hostname);
export const useEmulators=local;
export const firebaseConfig=local
  ? {apiKey:'demo-key',authDomain:'demo-instadate2.firebaseapp.com',projectId:'demo-instadate2',storageBucket:'demo-instadate2.appspot.com'}
  : await getHostedFirebaseConfig(globalThis.fetch);
