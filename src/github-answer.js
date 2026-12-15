import {AppError} from './errors.js';

// A refused GitHub request names the step of the publication it belonged to,
// the HTTP status and GitHub's own message, so a failed transfer says what
// GitHub answered instead of only that GitHub refused.
export const GITHUB_STEPS=['upload','tree','treeCheck','commit','branch','pages','repository'];
export function githubRequestStep(method,route){
 const at=String(route).split('?')[0];
 if(/\/git\/blobs(?:\/|$)/.test(at))return 'upload';
 if(/\/git\/trees(?:\/|$)/.test(at))return method==='GET'?'treeCheck':'tree';
 if(/\/git\/commits(?:\/|$)/.test(at))return 'commit';
 if(/\/git\/refs?(?:\/|$)/.test(at))return 'branch';
 if(/\/pages(?:\/|$)/.test(at))return 'pages';
 return 'repository';
}
// GitHub's message as plain text of at most 300 characters.
export const githubMessage=value=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]+/g,' ').trim().slice(0,300):'';
// status is null when GitHub accepted the request but its answer did not match what was sent.
export const githubRefusal=(step,status=null,message='')=>new AppError('PUBLISH_REMOTE',[{github:{step,status,message:githubMessage(message)}}]);
export function githubAnswerOf(error){
 const value=Array.isArray(error?.details)?error.details.find(item=>item?.github)?.github:null;
 if(!value||!GITHUB_STEPS.includes(value.step)||value.status!==null&&!Number.isSafeInteger(value.status))return null;
 return {step:value.step,status:value.status,message:githubMessage(value.message)};
}
