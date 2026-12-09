import React from 'react';
import {createRoot} from 'react-dom/client';
import {ThemeProvider} from '@aws-amplify/ui-react';
import {FaceLivenessDetectorCore} from '@aws-amplify/ui-react-liveness';
import '@aws-amplify/ui-react/styles.css';

// This component only owns the camera and SDK lifecycle. It never judges a
// match, saves an image, or asks for an uploaded file.
export function mountLivenessCamera(container,session,{onComplete,onCancel,onFailure}){
  if(!globalThis.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('This browser or connection does not support camera verification.');
  const {awsSessionId,region,credentials:c}=session;
  const validity=new Date(c.expiration);
  if(!awsSessionId||region!=='ap-southeast-5'||!(validity>Date.now())||
    !c.accessKeyId||!c.secretAccessKey||!c.sessionToken)throw new Error('Camera session unavailable.');
  const root=createRoot(container);
  root.render(<ThemeProvider><FaceLivenessDetectorCore
    sessionId={awsSessionId} region={region}
    config={{credentialProvider:async()=>({
      accessKeyId:c.accessKeyId,secretAccessKey:c.secretAccessKey,sessionToken:c.sessionToken,expiration:validity
    })}}
    onAnalysisComplete={onComplete} onUserCancel={onCancel} onError={onFailure}
  /></ThemeProvider>);
  return ()=>root.unmount();
}
