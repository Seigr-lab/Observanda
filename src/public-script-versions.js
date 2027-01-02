import {createHash} from 'node:crypto';

// A website keeps the app's own scripts as they were when it was last saved, so after an update a
// site may hold an earlier version of one. Every version a commit of this repository produced is
// recognized here by fingerprint (sha-256 of its text with LF line endings), never arbitrary code,
// so the site can still be opened, saved and published, and the next save that uses the script
// brings its current version. When a script changes, add its new fingerprint and keep the earlier
// ones: test/public-script-versions.test.js fails while the current version is missing.
// Each fingerprint names the last commit that produced it.
const versions={
 'public-lists.js':[
  'fea2a65023883031a67b63c412cac4830a47db88c4a6b1e7081054a57ac50482', // 1c76ad23
  '6c08f1571cd0465da8e31bc56b38304a3ee79bd543d84e4ac93e5e5d0908398a' // 747522e2
 ],
 'public-embed.js':[
  'd89ae53f4dee024fba8b5a2570f6dc92086098721785e999f429ad447a85fbc5', // 6f99e8b3
  '36ac63783c3bc85bdc8deeb6223af52eff670765fd3c237ed123f309f951265c', // 6cad4539
  '409078a9d745e8240ecb53214f4dba76918d48a94d9cb8337a5da193b0dfe15e' // 244eb147
 ],
 'public-popups.js':[
  '026ca496858f9b9785bc85c825f798a8d2e5946bcb4e74c314cf4f680ffdc912', // 6f99e8b3
  '47f14c27a5b668ce2309b106a4ec9afde02b8d1aa8b9c4bef96e81b3b306b14d' // 747522e2
 ],
 'public-feeds.js':[
  'c3dc0b42cb0ff160dd90b6b4ef4a8489dae5944f716398d9b21e46eaa658140b', // 36dc56ab
  '3da9f07e6706fc35a86f0bdd065f323784cf2c01f985f7df26e849ba09ef55a3', // 13946c9e
  'f6c870584fdf69d9864f62c654a1c3805ba820c7c4cd99f95e8f8491898ea54c' // 8e68597c
 ],
 'public-regions.js':[
  '9c6f22331211a098e4a4cbba0d110052196903ba4875d6c9e8a0dcd43c9a81a3' // 517939a9
 ],
 'public-consent.js':[
  '0154524ba97eccd64b8fbe3046d657693366714752a3176745a247852096dda3', // 3d41e6fc
  'b86ce6f4456cab6dc4c68df2839b3247582e3aeefd2f09262f74a07340448b66' // a notice that only the footer's button opens
 ],
 'public-surface.js':[
  '72d23d2fd38285d69b23cb94b3ae6747eb5e4af3bc01af0a30c82e17d7ac0c30' // the first 3D view of a published figure
 ]
};
export const PUBLIC_SCRIPT_VERSIONS=new Map(Object.entries(versions).map(([name,list])=>[name,new Set(list)]));
export const publicScriptFingerprint=content=>createHash('sha256').update(content.replaceAll('\r\n','\n')).digest('hex');
export function knownPublicScript(name,content){
 const known=PUBLIC_SCRIPT_VERSIONS.get(name);
 return !!known&&typeof content==='string'&&known.has(publicScriptFingerprint(content));
}
