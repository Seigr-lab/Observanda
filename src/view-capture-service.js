import {AppError} from './errors.js';
let capturer=null;
// Only the trusted desktop process installs a capturer (desktop-service.js), as it
// does the PDF renderer. Without the desktop app, such as `observanda open`, a
// picture is refused with VIEW_DESKTOP instead of waiting for a window that never comes.
export function installViewCapture(value){if(typeof value!=='function'||capturer)throw new AppError('INVALID');capturer=value;return ()=>{if(capturer===value)capturer=null;};}
export const viewCaptureAvailable=()=>capturer!==null;
export async function captureView(input,{signal}={}){
 const selected=capturer;if(!selected)throw new AppError('VIEW_DESKTOP');signal?.throwIfAborted();
 return selected(input,{signal});
}
