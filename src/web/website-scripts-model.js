// The Website scripts module: an author's own JavaScript on a website, allowed only while the
// optional module is on in Settings and the website's own Scripts switch is on. Shared by the
// editor and the service.
export const WEBSITE_SCRIPTS_MODULE='website-scripts';
// The module is on when it is chosen in Settings together with the website module it belongs to.
export function websiteScriptsModuleOn(settings){
 const chosen=Array.isArray(settings?.enabledModules)?settings.enabledModules:['publishing'];
 return chosen.includes(WEBSITE_SCRIPTS_MODULE)&&chosen.includes('publishing');
}
// Observanda's own visitor scripts keep their reserved names (public-gallery.js, public-embed.js
// and the others), checked by their fingerprints; an author's file may never take such a name.
export const reservedScriptName=name=>typeof name==='string'&&/(?:^|\/)public-[^/]*\.js$/i.test(name);
// A script file of the author's own: any other .js file of the website.
export const authorScriptName=name=>typeof name==='string'&&name.endsWith('.js')&&!reservedScriptName(name);
// The largest script file an author adds in the editor.
export const authorScriptByteLimit=2*1024*1024;
// How many pages a refusal names.
export const scriptPagesShown=20;
