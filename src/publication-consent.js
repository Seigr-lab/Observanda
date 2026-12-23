import {enhancePublicConsent} from './web/public-consent.js';

// The cookie notice's visitor script as published (src/website-cookie-notice.js). No page stores
// it: publishing always sends this version, so only this text is a known consent script.
export const PUBLIC_CONSENT_SCRIPT='('+enhancePublicConsent.toString()+')(document,window);\n';
export const knownConsentScript=content=>typeof content==='string'&&content.replaceAll('\r\n','\n')===PUBLIC_CONSENT_SCRIPT;
