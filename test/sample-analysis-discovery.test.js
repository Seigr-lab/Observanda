import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareLanguage,activateLanguage,t} from '../src/web/i18n/index.js';
import {FEATURE_MODULES} from '../src/web/feature-modules.js';
import {discoverableTools,toolDirectoryView} from '../src/web/tool-directory-ui.js';
import {moduleNavigationLabel} from '../src/web/module-presentation.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const load=locale=>prepareLanguage(locale,{fetcher:async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))})});

test('sample analysis is a tool: Tools and Find anything list it and opening it shows its sample page',async context=>{
 context.after(()=>activateLanguage('en'));
 const module=FEATURE_MODULES.find(item=>item.id==='laboratory');
 // Find anything lists exactly the discoverable tools, so both entries follow from this.
 assert.ok(discoverableTools().includes(module));
 // Opening a tool from Tools, Find anything or a pin runs its first navigation entry.
 assert.deepEqual(module.navigation[0],{action:'laboratory-samples',label:'Sample analysis',icon:'records'});
 for(const locale of ['en','ca','es','nb','nn']){
  await load(locale);activateLanguage(locale);
  assert.equal(moduleNavigationLabel(module,module.navigation[0]),t('dashboardEditors','moduleSamples'),locale);
  const enabled=toolDirectoryView({state:{book:{title:'Workspace'},dashboardSettings:{enabledModules:['laboratory']}},esc});
  assert.match(enabled,/data-tool-card="laboratory"[^]*?data-action="tool-launch" data-module-id="laboratory"/,locale);
  // Opening an enabled tool is the card's main action; enabling one is secondary.
  assert.match(enabled,/class="button primary" data-action="tool-launch" data-module-id="laboratory"/,locale);
  assert.ok(enabled.includes('<h2>'+esc(t('dashboardEditors','moduleSamples'))+'</h2>'),locale);
  const disabled=toolDirectoryView({state:{book:{title:'Workspace'},dashboardSettings:{enabledModules:[]}},esc});
  assert.match(disabled,/data-tool-card="laboratory"[^]*?data-action="tool-enable" data-module-id="laboratory"/,locale);
  assert.match(disabled,/class="button" data-action="tool-enable" data-module-id="laboratory"/,locale);
 }
});
