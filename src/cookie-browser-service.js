import {AppError} from './errors.js';
let checker=null;
// Only the desktop process installs the published-website check (desktop-service.js), as it does
// pictures of pages: it opens the website in a hidden window. Without the desktop app the cookie
// check reads the website's replies only.
export function installCookieBrowser(value){if(typeof value!=='function'||checker)throw new AppError('INVALID');checker=value;return ()=>{if(checker===value)checker=null;};}
export const cookieBrowserAvailable=()=>checker!==null;
export async function checkPublishedStorage(input,{signal}={}){
 const selected=checker;if(!selected)throw new AppError('VIEW_DESKTOP');signal?.throwIfAborted();
 return selected(input,{signal});
}
