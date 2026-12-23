// What a published website can store on a visitor's device, and why, for the cookie check
// (src/website-cookie-check.js), the notice it writes and the visitor's choice (public-consent.js).
//
// A website made in Observanda carries only the app's own scripts, under a policy that lets
// pictures, recordings, fonts and styles come only from the website itself
// (src/web/website-outgoing.js strictPagePolicy). The only content from other websites is the
// players and maps below, which load when a visitor asks. What each one stores once loaded was
// measured by loading it as a published page does (a restricted frame, after Load), in a new
// browser profile, before and after starting it. Each entry names when.
export const cookieCategories=Object.freeze(['necessary','preferences','statistics','marketing']);
// The visitor's own choice, kept in their browser so the notice does not ask on every page.
export const CONSENT_STORAGE_KEY='observanda-cookie-choice';
export const consentRecord=Object.freeze({name:CONSENT_STORAGE_KEY,kind:'local',category:'necessary',lifetime:'until-removed',purpose:'consent'});
export const embedCookieProviders=Object.freeze({
 youtube:{
  name:'YouTube',host:'www.youtube-nocookie.com',policy:'https://policies.google.com/privacy',measuredOn:'2026-12-23',
  // Google's player in its privacy-enhanced mode sets no cookies, but keeps the player's own data.
  category:'marketing',
  items:[
   {name:'yt-icons-last-purged',kind:'local',purpose:'player'},
   {name:'ytidb::LAST_RESULT_ENTRY_KEY',kind:'local',purpose:'player'},
   {name:'yt-player-caption-persistence',kind:'local',purpose:'preferences'},
   {name:'YtIdbMeta',kind:'indexedDB',purpose:'player'}
  ]
 },
 vimeo:{
  name:'Vimeo',host:'player.vimeo.com',policy:'https://vimeo.com/privacy',measuredOn:'2026-12-23',
  // With "do not track" only the security service in front of Vimeo sets cookies: it tells
  // people from automated traffic, which the player needs to load at all.
  category:'necessary',
  items:[
   {name:'__cf_bm',kind:'cookie',host:'.vimeo.com',lifetime:'30-minutes',purpose:'security'},
   {name:'cf_clearance',kind:'cookie',host:'.vimeo.com',lifetime:'1-year',purpose:'security'},
   {name:'__cf_ob',kind:'cookie',host:'player.vimeo.com',lifetime:'session',purpose:'security'},
   {name:'_cfPre_tabId',kind:'session',purpose:'security'}
  ]
 },
 openstreetmap:{
  name:'OpenStreetMap',host:'www.openstreetmap.org',policy:'https://osmfoundation.org/wiki/Privacy_Policy',measuredOn:'2026-12-23',
  category:'necessary',items:[]
 },
 bandcamp:{
  name:'Bandcamp',host:'bandcamp.com',policy:'https://bandcamp.com/privacy',measuredOn:'2026-12-23',
  // The player loads Google Tag Manager, a measuring service, beside the music.
  category:'statistics',
  items:[{name:'Google Tag Manager',kind:'service',host:'www.googletagmanager.com',purpose:'statistics'}]
 }
});
export const embedCookieCategory=provider=>embedCookieProviders[provider]?.category??null;
// A cookie or storage entry seen on a published website, by its name: the categories of the
// well-known ones a host or a service in front of it adds. Anything else is unknown and shown as
// such: only its author can say what it is for.
const knownNames=[
 [/^(?:__cf_bm|cf_clearance|__cflb|__cfruid|_cfuvid|__cf_ob|_cfPre_tabId)$/,'necessary'],
 [/^(?:_ga|_ga_.+|_gid|_gat.*|__utm[abctz])$/,'statistics'],
 [/^(?:_fbp|_gcl_.+|IDE|test_cookie|NID|_uetsid|_uetvid)$/,'marketing'],
 [/^observanda-cookie-choice$/,'necessary']
];
export function knownCookieCategory(name){
 for(const [pattern,category] of knownNames)if(pattern.test(String(name)))return category;
 return null;
}
