'use strict';
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,FieldPath}=require('firebase-admin/firestore');
const {getStorage}=require('firebase-admin/storage');
const {getAuth}=require('firebase-admin/auth');
const {getMessaging}=require('firebase-admin/messaging');
const {firestoreStore}=require('./firestore');
const {createMedia}=require('./media');
const {createVideoMedia}=require('../video/profile_video_media');
function createFirebaseServices(){
  const app=initializeApp(),storage=getStorage(app);
  const bucket={
    file:path=>storage.bucket(process.env.MEDIA_BUCKET||
      (process.env.FUNCTIONS_EMULATOR==='true'?(process.env.GCLOUD_PROJECT||'demo-instadate2')+'.appspot.com':undefined)).file(path)
  };
  return {
    sendPush:message=>getMessaging(app).send(message),
    store:firestoreStore(getFirestore(app),FieldPath),
    media:createMedia(bucket),
    videoMedia:createVideoMedia(bucket),
    auth:{delete:uid=>getAuth(app).deleteUser(uid),getUser:uid=>getAuth(app).getUser(uid),createCustomToken:uid=>getAuth(app).createCustomToken(uid)}
  };
}
module.exports={createFirebaseServices};
