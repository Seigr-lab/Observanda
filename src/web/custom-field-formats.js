// Exact text formats for record fields: identifiers, addresses and digests are
// kept verbatim, character for character. A format only validates; it never
// trims, folds case or otherwise rewrites what the author entered.
const hex=length=>new RegExp('^[0-9A-Fa-f]{'+length+'}$');
const digests={'md5':32,'sha-1':40,'sha-256':64,'sha-384':96,'sha-512':128,'sha3-256':64,'sha3-512':128,'blake2b-512':128,'blake3':64};
const checks={
 // One line without surrounding spaces: serial numbers, tags, commit ids, DOIs.
 identifier:value=>value.length<=1000&&!/[\x00-\x1f\x7f]/.test(value)&&value===value.trim(),
 // An absolute address with a scheme: https:, git:, ssh:, urn:, doi:, file: ...
 uri:value=>value.length<=4000&&/^[A-Za-z][A-Za-z0-9+.-]*:[^\s\x00-\x1f\x7f]+$/.test(value),
 ...Object.fromEntries(Object.entries(digests).map(([id,length])=>[id,value=>hex(length).test(value)])),
 // A length of time as written on a record sleeve or a schedule: m:ss or h:mm:ss.
 duration:value=>durationSeconds(value)!==null,
 // International Standard Recording Code (ISO 3901): country, registrant, year and designation,
 // written with all three hyphens or none.
 isrc:value=>/^[A-Za-z]{2}[A-Za-z0-9]{3}\d{7}$/.test(value)||/^[A-Za-z]{2}-[A-Za-z0-9]{3}-\d{2}-\d{5}$/.test(value),
 // International Standard Musical Work Code (ISO 15707), T-DDD.DDD.DDD-C, whose last digit checks the nine before it.
 iswc:value=>{const match=/^T(?:-(\d{3})\.(\d{3})\.(\d{3})-|(\d{9})|-(\d{9})-)(\d)$/.exec(value);if(!match)return false;
  const digits=(match[4]??match[5]??match[1]+match[2]+match[3]).split('').map(Number),sum=digits.reduce((total,digit,index)=>total+(index+1)*digit,1);
  return (10-sum%10)%10===Number(match[6]);}
};
// The seconds a duration names, or null when it is not one: minutes and seconds (m:ss, minutes
// unbounded) or hours, minutes and seconds (h:mm:ss).
export function durationSeconds(value){
 if(typeof value!=='string'||value.length>16)return null;
 const match=/^(\d{1,6}):([0-5]\d)$/.exec(value)??/^(\d{1,4}):([0-5]\d):([0-5]\d)$/.exec(value);if(!match)return null;
 return match.length===3?Number(match[1])*60+Number(match[2]):Number(match[1])*3600+Number(match[2])*60+Number(match[3]);
}
// A total of seconds written as m:ss below an hour and h:mm:ss from an hour on.
export function durationText(seconds){
 const whole=Math.max(0,Math.floor(seconds)),hours=Math.floor(whole/3600),minutes=Math.floor(whole%3600/60),rest=String(whole%60).padStart(2,'0');
 return hours?hours+':'+String(minutes).padStart(2,'0')+':'+rest:minutes+':'+rest;
}
export const TEXT_FIELD_FORMATS=Object.freeze(Object.keys(checks));
export const textFieldFormatDigest=format=>Object.hasOwn(digests,format);
export const validTextFieldFormat=format=>typeof format==='string'&&Object.hasOwn(checks,format);
export const textFieldValueValid=(format,value)=>typeof value==='string'&&validTextFieldFormat(format)&&checks[format](value);
// A digest has an exact length; other formats keep the general text limit.
export const textFieldFormatLength=format=>textFieldFormatDigest(format)?digests[format]:format==='uri'?4000:format==='identifier'?1000:format==='duration'?16:format==='isrc'||format==='iswc'?15:10000;
