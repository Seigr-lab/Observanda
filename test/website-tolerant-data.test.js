import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {normalizeFeedCriteria} from '../src/website-feed-query.js';
import {validateForwards} from '../src/website-page-forwards.js';
import {validateDiscovery,emptyDiscovery} from '../src/website-discovery-settings.js';
import {checkRegions} from '../src/website-region-model.js';
import {compileWebsiteFeedTemplate,withoutLaterSlots} from '../src/website-feed-template.js';
import {feedOptions,checkedFeedOptions,withFeedOptions,prunedWebsiteOptions} from '../src/website-options.js';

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
 const later={...raw,laterSetting:{kept:true},options:{feeds:{},laterSection:{a:1}},discovery:{...emptyDiscovery(),laterDiscovery:'x'},forwards:[{from:'old.html',page:'a'.repeat(64),fragment:'record-1'}]};
 await store.scope(()=>store.commit(later),{write:true});
 let opened=await store.open(id);
 const saved=await store.save(id,{expectedRevision:opened.site.revision,html:opened.html.replace('</main>','<p>Edited here.</p></main>'),css:opened.css});
 assert.match(saved.html,/Edited here\./);
 const after=await store.scope(()=>store.raw(id));
 assert.deepEqual(after.laterSetting,{kept:true});
 assert.deepEqual(after.options,{laterSection:{a:1}},'an empty known section is dropped, a section of a later version is kept');
 assert.equal(after.discovery.laterDiscovery,'x');
 assert.deepEqual(after.forwards,[{from:'old.html',page:'a'.repeat(64),fragment:'record-1'}]);
});

test('stored criteria, forwards, regions, search settings and designs of a later version are read, input stays strict',()=>{
 // List criteria: a stored key of a later version is kept where it is and not used; a caller's is refused.
 assert.deepEqual(normalizeFeedCriteria({recordType:'run',laterKey:true},{stored:true}),{recordType:'run'});
 assert.throws(()=>normalizeFeedCriteria({recordType:'run',laterKey:true}),{code:'INVALID'});
 // A forward row, search settings and regions with later keys read as valid.
 assert.doesNotThrow(()=>validateForwards([{from:'old.html',page:'b'.repeat(64),later:1}]));
 assert.throws(()=>validateForwards([{from:'old.html',page:'short'}]),{code:'FORMAT'},'a malformed known value is still damage');
 assert.doesNotThrow(()=>validateDiscovery({...emptyDiscovery(),later:{}}));
 const component=randomUUID();
 assert.doesNotThrow(()=>checkRegions({components:[{id:component}],regions:{slots:{},overrides:[{scope:'page',path:'index.html',slot:'sidebar',component:null,later:true}],later:[]}}));
 // A stored design with a slot of a later version draws that slot empty; a caller's design is refused.
 const design='<article><h3 data-feed-field="title"></h3><p data-feed-field="laterSlot"></p></article>';
 assert.throws(()=>compileWebsiteFeedTemplate(design),{code:'INVALID'});
 const drawn=compileWebsiteFeedTemplate(design,{stored:true}).render({row:{title:'Run 3',tags:[]},page:'index.html',instance:'one'});
 assert.match(drawn,/Run 3/);assert.match(drawn,/<p data-feed-field="laterSlot"><\/p>/);
 // A design with this version's later slots is stored for earlier versions without them.
 assert.equal(withoutLaterSlots('<article><h3 data-feed-field="title"></h3><p data-feed-field="outcome"></p></article>'),'<article><h3 data-feed-field="title"></h3></article>');
});

test('a list\'s options are read value by value, keep what this version does not know, and go with their list',()=>{
 const manifest={id:'site',feeds:[{id:'list-1'}],forwards:[],pages:[],options:{feeds:{'list-1':{include:[{recordType:'experiment'},{recordType:'run'}],exclude:'not a list',withoutRuns:true,laterOption:7},'gone':{withoutRuns:true}},laterSection:{}}};
 const read=feedOptions(manifest,'list-1');
 assert.deepEqual(read.include,[{recordType:'experiment'},{recordType:'run'}]);
 assert.deepEqual(read.exclude,[],'a malformed value is left unused, the rest of the entry still applies');
 assert.equal(read.withoutRuns,true);
 assert.deepEqual(feedOptions({},'list-1'),{include:[],exclude:[],withoutRuns:false,cardFields:null,itemHTML:null},'a website without options reads as before');
 const written=withFeedOptions(manifest,'list-1',{include:[],exclude:[{typeLabel:'Label release'}],withoutRuns:false});
 assert.deepEqual(written.options.feeds['list-1'],{laterOption:7,exclude:[{typeLabel:'Label release'}]});
 const pruned=prunedWebsiteOptions(written,page=>page.path);
 assert.deepEqual(Object.keys(pruned.options.feeds),['list-1'],'the options of a removed list go with it');
 assert.deepEqual(pruned.options.laterSection,{});
 assert.throws(()=>checkedFeedOptions({include:[{recordType:'run'}],exclude:[{recordType:'run'}]}),{code:'INVALID'});
 assert.throws(()=>checkedFeedOptions({include:[{recordType:'no-such-type'}]}),{code:'INVALID'});
});
