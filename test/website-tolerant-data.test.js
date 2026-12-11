import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {validateForwards} from '../src/website-page-forwards.js';
import {validateDiscovery,emptyDiscovery} from '../src/website-discovery-settings.js';
import {checkRegions} from '../src/website-region-model.js';

// Website data is read tolerantly: a value a later version adds is kept and not used, never refused,
// so a website saved by a later version keeps working in this one and the other way round.
async function fixture(t){
 const root=await mkdtemp(path.join(os.tmpdir(),'website-tolerant-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:100});});
 const workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)});
 workspace.catalogue=()=>assert.fail('Website data opened a research store');
 return new WebsiteFileStore(workspace);
}

test('values of a later version stay in a website through its saves and are not used',async t=>{
 const store=await fixture(t),created=await store.create({name:'Field notes'}),id=created.site.id;
 // A later version's website: its own options, a forward with a part and a search setting it added.
 const raw=await store.scope(()=>store.raw(id));
 const later={...raw,laterSetting:{kept:true},discovery:{...emptyDiscovery(),laterDiscovery:'x'},forwards:[{from:'old.html',page:'a'.repeat(64),fragment:'record-1'}]};
 await store.scope(()=>store.commit(later),{write:true});
 let opened=await store.open(id);
 const saved=await store.save(id,{expectedRevision:opened.site.revision,html:opened.html.replace('</main>','<p>Edited here.</p></main>'),css:opened.css});
 assert.match(saved.html,/Edited here\./);
 const after=await store.scope(()=>store.raw(id));
 assert.deepEqual(after.laterSetting,{kept:true});
 assert.equal(after.discovery.laterDiscovery,'x');
 assert.deepEqual(after.forwards,[{from:'old.html',page:'a'.repeat(64),fragment:'record-1'}]);
});

test('stored forwards, regions and search settings of a later version are read',()=>{
 // A forward row, search settings and regions with later keys read as valid.
 assert.doesNotThrow(()=>validateForwards([{from:'old.html',page:'b'.repeat(64),later:1}]));
 assert.throws(()=>validateForwards([{from:'old.html',page:'short'}]),{code:'FORMAT'},'a malformed known value is still damage');
 assert.doesNotThrow(()=>validateDiscovery({...emptyDiscovery(),later:{}}));
 const component=randomUUID();
 assert.doesNotThrow(()=>checkRegions({components:[{id:component}],regions:{slots:{},overrides:[{scope:'page',path:'index.html',slot:'sidebar',component:null,later:true}],later:[]}}));
});

