import {enhancePublicConsent} from './web/public-consent.js';

// The cookie notice's visitor script as published (src/website-cookie-notice.js). No page stores
// it: publishing always sends this version, and earlier ones are recognized by fingerprint in
// public-script-versions.js, so a published website imported again still opens.
export const PUBLIC_CONSENT_SCRIPT='('+enhancePublicConsent.toString()+')(document,window);\n';
