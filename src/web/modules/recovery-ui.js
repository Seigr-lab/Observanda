import '../i18n/catalogues/moduleRecovery.js';
import {t} from '../i18n/index.js';
import {language as appLanguage} from '../i18n/index.js';
const tr=(key,args)=>t('moduleRecovery',key,args);
export function moduleRecoveryView(recovery,{esc,button}){
 if(!recovery.available.length&&!recovery.loading&&!recovery.listError&&!recovery.page?.previousCursor&&!recovery.page?.nextCursor)return '';
 const disabled=recovery.loading?'disabled':'';
 // A compact notice: one heading line with Refresh, one short row per draft, and page buttons only when there are more pages,
 // so the list it sits above stays on the first screen.
 const paged=recovery.page?.previousCursor||recovery.page?.nextCursor;
 return `<section class="module-recovery" aria-label="${esc(tr('heading'))}" aria-busy="${recovery.loading}"><div class="module-recovery-heading"><h2>${esc(tr('heading'))}</h2>${button(tr('refresh'),'recovery-refresh',disabled,'subtle')}</div>
  ${recovery.loading?'<p role="status">'+esc(tr('loading'))+'</p>':''}
  ${recovery.listError?'<p role="alert">'+esc(recovery.listError.message??tr('failed'))+'</p>'+button(tr('retry'),'recovery-retry'):''}
  ${recovery.available.length?`<div class="module-recovery-items">${recovery.available.map(r=>`<div class="module-inline" data-recovery-item="${r.id}"><span>${esc(r.titles.join(', '))}${r.count>r.titles.length?' '+esc(tr('more',{count:r.count-r.titles.length})):''} · ${esc(new Date(r.updatedAt).toLocaleString(appLanguage()))}</span>${button(tr('restore'),'recover',`data-id="${r.id}" ${disabled}`)}${button(tr('discard'),'remove-recovery',`data-id="${r.id}" ${disabled}`,'subtle')}</div>`).join('')}</div>`:''}
  ${paged?`<nav class="module-actions" aria-label="${esc(tr('pages'))}">${button(tr('previous'),'recovery-previous',recovery.page?.previousCursor?disabled:'disabled')}${button(tr('next'),'recovery-next',recovery.page?.nextCursor?disabled:'disabled')}</nav>`:''}
 </section>`;
}
