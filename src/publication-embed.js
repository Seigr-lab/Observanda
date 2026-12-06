import {enhancePublicEmbeds} from './web/public-embed.js';

// The script that loads a page's videos and maps when a visitor asks, as sites keep it.
// Only this exact text is accepted under its name.
export const PUBLIC_EMBED_SCRIPT='('+enhancePublicEmbeds.toString()+')(document);\n';
