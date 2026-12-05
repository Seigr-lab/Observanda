import {publicationText} from './publication-review.js';

// What a live check found wrong with one file, in the reader's words.
const liveReasons={removed:'liveRemoved',missing:'liveMissing',size:'liveMismatch',hash:'liveMismatch',unavailable:'liveUnavailable',manifest:'liveManifestInvalid',inventory:'liveManifestInvalid',metadata:'liveVerificationMetadata'};
export const liveIssueText=issue=>publicationText(liveReasons[issue?.reason]??'liveUnavailable');

export function publicationErrorView(error,esc,{titleId}={}){
 const kinds={PUBLISH_NOT_LIVE:['liveIssues',liveReasons]};
 const kind=kinds[error?.code];if(!kind)return null;
 const [title,reasons]=kind,rows=(error.details??[]).slice(0,100);
 return `<section role="alert"><h2${titleId?` id="${esc(titleId)}"`:''}>${esc(publicationText(title))}</h2><p>${esc(error.message)}</p><ul>${rows.map(issue=>`<li><code>${esc(issue.path??'')}${issue.fragment?'#'+esc(issue.fragment):''}</code>: ${esc(publicationText(reasons[issue.reason]??'liveUnavailable'))}</li>`).join('')}</ul></section>`;
}
