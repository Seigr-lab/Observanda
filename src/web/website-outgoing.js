// What a published page may send to or load from other websites, used by the editor and the service
// alike: forms that send visitors' answers to an https address the author chose, and videos and maps
// from a short list of providers, loaded only when a visitor asks (see public-embed.js). Nothing else
// on a page reaches another website.
const number='-?\\d{1,3}(?:\\.\\d{1,10})?';
export const embedProviders={
 youtube:{name:'YouTube',origin:'https://www.youtube-nocookie.com',ratio:'16 / 9',source:/^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}(?:\?start=\d{1,6})?$/},
 vimeo:{name:'Vimeo',origin:'https://player.vimeo.com',ratio:'16 / 9',source:/^https:\/\/player\.vimeo\.com\/video\/\d{1,12}\?dnt=1$/},
 openstreetmap:{name:'OpenStreetMap',origin:'https://www.openstreetmap.org',ratio:'4 / 3',source:new RegExp('^https://www\\.openstreetmap\\.org/export/embed\\.html\\?bbox='+number+'%2C'+number+'%2C'+number+'%2C'+number+'&layer=mapnik(?:&marker='+number+'%2C'+number+')?$')},
 // Bandcamp's compact player for an album or a track: play, previous and next, a fixed height.
 bandcamp:{name:'Bandcamp',origin:'https://bandcamp.com',ratio:null,source:/^https:\/\/bandcamp\.com\/EmbeddedPlayer\/(?:album=\d{1,12}\/track=\d{1,12}|album=\d{1,12}|track=\d{1,12})\/size=large\/bgcol=[0-9a-f]{6}\/linkcol=[0-9a-f]{6}\/artwork=none\/tracklist=false\/transparent=true\/$/}
};
// Bandcamp's own player address, or the embed code it gives, as the compact player: the album or
// track it plays and the link colour chosen there are kept, every other option is fixed.
function bandcampPlayer(text){
 const code=/<iframe\b[^>]*\bsrc=["']([^"']+)["']/i.exec(text)?.[1]??text;
 let url;try{url=new URL(code.trim());}catch{return null;}
 if(url.protocol!=='https:'||url.hostname!=='bandcamp.com'||!url.pathname.startsWith('/EmbeddedPlayer/'))return null;
 const options=new Map();
 for(const part of url.pathname.slice('/EmbeddedPlayer/'.length).split('/').filter(Boolean)){const [key,value]=part.split('=');if(!key||value===undefined||options.has(key))return null;options.set(key,value);}
 const id=key=>options.has(key)?(/^\d{1,12}$/.test(options.get(key))?options.get(key):false):null;
 const album=id('album'),track=id('track');if(album===false||track===false||!album&&!track)return null;
 const colour=key=>/^[0-9a-f]{6}$/i.test(options.get(key)??'')?options.get(key).toLowerCase():null;
 const plays=(album?'album='+album+(track?'/track='+track:''):'track='+track);
 const source='https://bandcamp.com/EmbeddedPlayer/'+plays+'/size=large/bgcol='+(colour('bgcol')??'ffffff')+'/linkcol='+(colour('linkcol')??'0687f5')+'/artwork=none/tracklist=false/transparent=true/';
 return {provider:'bandcamp',source,page:'https://bandcamp.com/EmbeddedPlayer/'+plays+'/size=large/tracklist=true/'};
}
export function embedProvider(source){
 if(typeof source!=='string')return null;
 return Object.entries(embedProviders).find(([,provider])=>provider.source.test(source))?.[0]??null;
}
const clamp=(value,low,high)=>Math.min(high,Math.max(low,value));
const fixed=value=>String(Math.round(value*1e6)/1e6);
// An address copied from the provider's own page becomes the address of its player or map.
export function embedFromAddress(text){
 if(/bandcamp\.com\/EmbeddedPlayer\//i.test(String(text)))return bandcampPlayer(String(text));
 let url;try{url=new URL(String(text).trim());}catch{return null;}
 if(url.protocol!=='https:'&&url.protocol!=='http:')return null;
 const host=url.hostname.replace(/^(?:www\.|m\.)/,'');
 if(['youtube.com','youtube-nocookie.com','youtu.be','music.youtube.com'].includes(host)){
  const id=host==='youtu.be'?url.pathname.slice(1):url.searchParams.get('v')??url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1];
  if(!/^[A-Za-z0-9_-]{11}$/.test(id??''))return null;
  const time=url.searchParams.get('t')??url.searchParams.get('start'),seconds=time&&/^\d+s?$/.test(time)?Number.parseInt(time,10):0;
  return {provider:'youtube',source:'https://www.youtube-nocookie.com/embed/'+id+(seconds?'?start='+seconds:''),page:'https://www.youtube.com/watch?v='+id};
 }
 if(host==='vimeo.com'||host==='player.vimeo.com'){
  const id=url.pathname.match(/(?:^|\/)(\d{1,12})(?:\/|$)/)?.[1];if(!id)return null;
  return {provider:'vimeo',source:'https://player.vimeo.com/video/'+id+'?dnt=1',page:'https://vimeo.com/'+id};
 }
 if(host==='openstreetmap.org'){
  // A place given as the map's own view (#map=zoom/lat/lon), with a marker when the address has one.
  const view=url.hash.match(/map=(\d{1,2})\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/);
  const marker=[url.searchParams.get('mlat'),url.searchParams.get('mlon')].map(Number);
  const zoom=view?clamp(Number(view[1]),1,19):marker.every(Number.isFinite)?15:null,lat=view?Number(view[2]):marker[0],lon=view?Number(view[3]):marker[1];
  if(zoom===null||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85||Math.abs(lon)>180)return null;
  const width=clamp(360/2**zoom*2.4,0.0005,360),height=width*0.6;
  const box=[clamp(lon-width/2,-180,180),clamp(lat-height/2,-85,85),clamp(lon+width/2,-180,180),clamp(lat+height/2,-85,85)].map(fixed).join('%2C');
  const marked=marker.every(Number.isFinite)?'&marker='+fixed(marker[0])+'%2C'+fixed(marker[1]):'';
  return {provider:'openstreetmap',source:'https://www.openstreetmap.org/export/embed.html?bbox='+box+'&layer=mapnik'+marked,page:'https://www.openstreetmap.org/#map='+zoom+'/'+fixed(lat)+'/'+fixed(lon)};
 }
 return null;
}
// A form sends answers only to an https address on another host, never to this computer.
export function formTarget(action){
 try{
  const url=new URL(action);
  if(url.protocol!=='https:'||url.username||url.password||url.hash||/^(?:localhost|127\.|\[::1\]|0\.0\.0\.0)/i.test(url.hostname)||!url.hostname.includes('.'))return null;
  return url.origin;
 }catch{return null;}
}
export const formMethods=['post','get'];
// A website with its own scripts (the Website scripts module) may load scripts from the https
// addresses its author lists: each listed as an origin only (https://host or https://host:port),
// with no name or password, on a public host, never this computer or a private network.
const privateHost=host=>/^(?:localhost|.*\.localhost|.*\.local|.*\.internal|.*\.home\.arpa)$/i.test(host)||
 /^(?:0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(?:1[6-9]|2\d|3[01])\.|^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)||host.startsWith('[');
export const scriptOriginLimit=40;
// The origin an author typed, as the address scripts may come from; null when it is not one.
export function scriptOrigin(value){
 if(typeof value!=='string'||value.length>300)return null;
 let url;try{url=new URL(value.trim());}catch{return null;}
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/'||!url.hostname.includes('.')||privateHost(url.hostname))return null;
 // Only an origin, written as one (a closing slash aside): a path or a default port written out is not.
 if(value.trim().replace(/\/$/,'').toLowerCase()!==url.origin)return null;
 return url.origin;
}
// The origin a script element's src loads from, when it is an https address on a public host.
export function scriptSourceOrigin(src){
 if(typeof src!=='string')return null;
 let url;try{url=new URL(src.trim());}catch{return null;}
 if(url.protocol!=='https:'||url.username||url.password||!url.hostname.includes('.')||privateHost(url.hostname))return null;
 return url.origin;
}
// The policy a page may carry: the strict one, allowing only its own forms' and embeds' addresses.
export const strictPagePolicy="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; connect-src 'self'";
// scriptOrigins: the listed addresses the page's own scripts load from (never inline code or eval).
// Cloudflare Web Analytics, which Cloudflare adds to the pages of a website it serves.
export const cloudflareAnalyticsScript='https://static.cloudflareinsights.com',cloudflareAnalyticsReport='https://cloudflareinsights.com';
// The policy publishing gives a page that has none (src/website-page-security.js): the page's own
// policy, with the style attributes and blocks the editor writes, and Cloudflare's visitor
// counting when the website is served by Cloudflare.
export function publishedPagePolicy(formOrigins=[],frameOrigins=[],scriptOrigins=[],{analytics=false}={}){
 let policy=pagePolicy(formOrigins,frameOrigins,analytics?[...scriptOrigins,cloudflareAnalyticsScript]:scriptOrigins).replace("style-src 'self'","style-src 'self' 'unsafe-inline'");
 if(analytics)policy=policy.replace("connect-src 'self'","connect-src 'self' "+cloudflareAnalyticsReport);
 return policy;
}
export function pagePolicy(formOrigins=[],frameOrigins=[],scriptOrigins=[]){
 const forms=[...new Set(formOrigins)].sort(),frames=[...new Set(frameOrigins)].sort(),scripts=[...new Set(scriptOrigins)].sort();
 let policy=strictPagePolicy.replace("form-action 'none'",'form-action '+(forms.length?forms.join(' '):"'none'"));
 if(scripts.length)policy=policy.replace("script-src 'self'","script-src 'self' "+scripts.join(' '));
 if(frames.length)policy+='; frame-src '+frames.join(' ');
 return policy;
}
