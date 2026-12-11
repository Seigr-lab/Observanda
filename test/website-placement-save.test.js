import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {labBookContent} from './lab-book-fixture.js';
import {convertPublicationRecord} from '../src/publication-conversion-render.js';

// A placed record leaves a page through its own command. Saving the page without it is refused
// with that reason, not as if the website had changed meanwhile.
test('a page saved without a record placed on it is refused with its own reason',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'website-placement-save-'));await mkdir(path.join(root,'.observanda'));
 t.after(async()=>{
  await closeIdleMutationFiles();if(path.dirname(root)!==path.resolve(os.tmpdir())||!path.basename(root).startsWith('website-placement-save-'))throw Error('Unexpected fixture');
  await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});
 });
 const book=labBookContent('A closer look'),workspace=new Workspace(root,{id:randomUUID(),key:randomBytes(32)}),store=new WebsiteFileStore(workspace);
 const record={...book.entries[1],id:randomUUID(),attachments:[],share:true},provenance={recordId:record.id,workspaceId:workspace.vault.id,notebookId:record.notebookId},sourceId=websiteSourceId(provenance);
 const converted=await convertPublicationRecord({},book,record);
 await store.putSource({sourceId,provenance,title:record.title,html:converted.html,css:converted.css,assets:converted.assets},{token:await store.beginSourceUpdate({sourceId,target:'website',provenance})});
 const created=await store.create({name:'Field notes'}),placed=await store.insertSource(created.site.id,{sourceId,expectedRevision:created.site.revision});
 const save=html=>store.save(created.site.id,{path:placed.path,expectedRevision:placed.site.revision,html,css:placed.css});
 const start=placed.html.indexOf('<section data-observanda-source='),end=placed.html.indexOf('</section>',placed.html.lastIndexOf('data-observanda-part'))+'</section>'.length;
 assert.ok(start>0&&end>start);
 await assert.rejects(save(placed.html.slice(0,start)+placed.html.slice(end)),{code:'WEBSITE_PLACEMENT_MISSING'});
 // Changing the record's own copy on the page is still refused as before.
 const title=placed.html.indexOf('<section data-observanda-part="title">',start),titleEnd=placed.html.indexOf('</section>',title)+'</section>'.length;
 assert.ok(title>start&&titleEnd<end);
 await assert.rejects(save(placed.html.slice(0,title)+placed.html.slice(titleEnd)),{code:'CONFLICT'});
 // Keeping the placement, the page saves.
 const saved=await save(placed.html.replace('</main>','<p>A note after the record.</p></main>'));
 assert.match(saved.html,/A note after the record\./);
});
