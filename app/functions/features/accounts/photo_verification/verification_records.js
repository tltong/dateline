'use strict';
const {id}=require('../../../shared/errors');
const verificationPath=u=>'photoVerifications/'+id(u);
const currentBadges=(photos=[],verified={})=>Object.fromEntries(photos.filter(p=>Object.hasOwn(verified,p)&&Number.isFinite(verified[p])).map(p=>[p,verified[p]]));
function badgeView(photos=[],verified={}){
 const photoVerified=photos.map(p=>Object.hasOwn(verified,p)&&Number.isFinite(verified[p]));
 return {photoVerified,profileVerified:photoVerified.includes(true)};
}
const preferredPhotoIndex=(photos,verified)=>Math.max(0,badgeView(photos,verified).photoVerified.indexOf(true));
const publicProfile=(p,age=null)=>{
 const {verifiedPhotos,photos=[],birthYear,fullName,age:storedAge,...fields}=p;
 return {...fields,...(Number.isInteger(age)?{age}:{}),...badgeView(photos,verifiedPhotos),photos:photos.map((_,i)=>i)};
};
module.exports={verificationPath,currentBadges,badgeView,publicProfile,preferredPhotoIndex};
