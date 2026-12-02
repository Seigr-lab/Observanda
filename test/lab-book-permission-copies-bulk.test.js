// Changing a lab book's publication permissions settles every record's website and PDF
// copy with a number of website writers that grows with groups of records, not with
// each copy, and converts each newly permitted copy exactly once.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {runFixture} from './run-fixture.js';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {PublicationConversion} from '../src/publication-conversion.js';
import {WebsiteFileStore} from '../src/website-file-store.js';
import {clearVault} from '../src/encryption.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';

const N=20,GROUP=16;
test('a lab book permission change settles its records copies in groups',{timeout:600000},async t=>{
 const {book,parent}=runFixture(N,0),notebook=book.notebooks.find(item=>item.id===parent.notebookId);
 notebook.share=false;notebook.sharePdf=false;
 for(const record of book.entries){record.share=true;record.sharePdf=true;}
 const records=book.entries.filter(record=>record.notebookId===notebook.id),copies=records.length*2;
 const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-permission-copies-'));
 const f=await encryptedFixture(directory,book),store=new WebsiteFileStore(f.workspace),conversion=new PublicationConversion(f.workspace,{store});
 const scope=WebsiteFileStore.prototype.scope,composition=PublicationConversion.prototype.composition;let writers=0,conversions=0;
 // A writer opened inside another writer shares it; only writers of their own count.
 WebsiteFileStore.prototype.scope=function(operation,options){if(options?.write&&this.writerToken()===null)writers++;return scope.call(this,operation,options);};
 PublicationConversion.prototype.composition=function(...args){conversions++;return composition.apply(this,args);};
 t.after(async()=>{WebsiteFileStore.prototype.scope=scope;PublicationConversion.prototype.composition=composition;await closeIdleMutationFiles();await clearVault(f.vault);await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 const permit=value=>conversion.mutateNotebook(f.workspace,notebook.id,()=>f.workspace.update(current=>{const item=current.notebooks.find(entry=>entry.id===notebook.id);item.share=value;item.sharePdf=value;return current;}));
 // One writer for the save's turn, then one per group to fence and one per group to settle.
 const bound=1+2*Math.ceil(copies/GROUP);
 const measure=async value=>{writers=0;conversions=0;await permit(value);return {writers,conversions};};
 const copy=(record,target)=>store.sourceForRecord({workspaceId:book.id,recordId:record.id,target});

 const granted=await measure(true);
 assert.equal(granted.conversions,copies,'each newly permitted copy is converted once');
 assert.ok(granted.writers<=bound,'website writers '+granted.writers+' for '+copies+' copies');
 for(const record of records)for(const target of ['website','pdf'])assert.equal((await copy(record,target))?.visible,true,record.title+' '+target);
 assert.equal(await store.scope(async()=>(await store.pendingSources()).size),0);

 // Saving the same permissions again converts nothing.
 const unchanged=await measure(true);
 assert.equal(unchanged.conversions,0);
 assert.ok(unchanged.writers<=bound,'website writers '+unchanged.writers);
 for(const record of records)assert.equal((await copy(record,'website')).visible,true);

 // Withdrawing the permissions hides every copy at once, without converting any.
 const withdrawn=await measure(false);
 assert.equal(withdrawn.conversions,0);
 assert.ok(withdrawn.writers<=bound,'website writers '+withdrawn.writers);
 for(const record of records)for(const target of ['website','pdf'])assert.equal((await copy(record,target)).visible,false,record.title+' '+target);
 assert.equal(await store.scope(async()=>(await store.pendingSources()).size),0);
});
