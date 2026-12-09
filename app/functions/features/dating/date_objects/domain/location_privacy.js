'use strict';
const {need}=require('../../../../shared/errors');
const textKey=s=>String(s??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const publicArea=d=>d.areaReviewed===true&&typeof d.area==='string'&&!!d.area.trim()&&textKey(d.area)!==textKey(d.city)?d.area:'';
const revealsVenue=(text,terms=[])=>/(?:https?:\/\/|www\.|\b(?:maps\.|maps\.app|maps\.google|goo\.gl|waze\.com|what3words\.com|plus\.codes)|\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b|[+-]?\d{1,3}\.\d{3,}\s*[,;]\s*[+-]?\d{1,3}\.\d{3,}|\b\d{1,5}[a-z]?\s*,?\s+(?:jalan|lorong|persiaran|lebuh|street|road|avenue|[\p{L}]+\s+(?:street|road|avenue))\b|\b(?:unit|suite|lot)\s*(?:no\.?\s*)?#?\d)/iu.test(text)||
 terms.map(textKey).filter(x=>x.length>=4).some(x=>(' '+textKey(text)+' ').includes(' '+x+' '));
function checkPublicCopy(date,venueTerms){
 const terms=[...venueTerms,date.placeId,date.locationNote];
 need(![date.comment,date.customDateType].some(text=>revealsVenue(text,terms)),
  'invalid-argument','Keep the exact venue, address and map links out of public comments and the date type. Use the private location note.');
}
const participantCanSeeVenue=(date,uid,pair)=>date.selectedGuest===uid&&
 ['confirmed','completed'].includes(date.state)&&pair?.status==='confirmed';
module.exports={publicArea,checkPublicCopy,participantCanSeeVenue,revealsVenue};
