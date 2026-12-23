import {contrastRatio} from './themes.js';

// Application identity is independent of the user's publication branding.
// One living logo: its ink and eye-white layers come from /observanda.svg and take the theme's colours.
export const applicationMark='<svg class="app-logo" viewBox="-1607.15 -1615.9 3227.6 3227.6" width="31" height="31" aria-hidden="true" focusable="false"><use href="/observanda.svg#eyes"/><use href="/observanda.svg#ink"/></svg>';

// On a light surface the ink is drawn in the theme's text colour; on a dark surface the eye-whites are,
// and the ink takes the surface itself, so the eyes read the same way on every theme.
export function applyApplicationBrand(appearance){
 for(const context of ['surface','background']){
  const dark=contrastRatio(appearance[context],'#ffffff')>contrastRatio(appearance[context],'#000000');
  document.documentElement.style.setProperty('--app-logo-'+context+'-ink',dark?'transparent':'var(--ui-text)');
  document.documentElement.style.setProperty('--app-logo-'+context+'-eyes',dark?'var(--ui-text)':'transparent');
 }
}
