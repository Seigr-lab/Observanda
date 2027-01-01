import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {catalogueBinding,publishCatalogueBinding,CATALOGUE_FILE} from '../src/postgres-activation.js';
import os from 'node:os';
import {encryptedFixture} from './browser/encrypted-fixture.js';
import {createNotebook} from '../src/model.js';
import {clearVault} from '../src/encryption.js';
import {ProjectRegistry} from '../src/project-registry.js';
import {Workspace} from '../src/storage.js';

const temporaryDirectory=async t=>{const directory=await fs.mkdtemp(path.join(os.tmpdir(),'observanda-unchanged-files-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));return directory;};
test('an unchanged database binding is reused and a replaced or damaged one is read again',async t=>{
 const root=await temporaryDirectory(t);await fs.mkdir(path.join(root,'.observanda'));assert.equal(await catalogueBinding(root),null);
 const [first,second,cluster]=[randomUUID(),randomUUID(),randomUUID()];await publishCatalogueBinding(root,first,{cluster});
 const read=await catalogueBinding(root);assert.equal(read.id,first);read.id='changed by a caller';assert.equal((await catalogueBinding(root)).id,first,'every caller gets its own copy');
 await publishCatalogueBinding(root,second,{cluster});assert.equal((await catalogueBinding(root)).id,second);
 await fs.writeFile(path.join(root,CATALOGUE_FILE),'{}');await assert.rejects(catalogueBinding(root),{code:'CATALOGUE_DAMAGED'});await assert.rejects(catalogueBinding(root),{code:'CATALOGUE_DAMAGED'});
 await fs.unlink(path.join(root,CATALOGUE_FILE));assert.equal(await catalogueBinding(root),null);
});
test('a directory marker already read still needs the key, and the right one',{timeout:60000},async t=>{
 const directory=await temporaryDirectory(t),book=createNotebook('Research Workspace'),{workspace,vault}=await encryptedFixture(directory,book);t.after(()=>clearVault(vault));
 const registry=new ProjectRegistry(workspace,book.id),root=path.join(workspace.root,'Field Project');
 await registry.apply(await registry.version(),[{state:'active',entry:{projectId:randomUUID(),namespaceId:randomUUID(),vaultId:randomUUID(),root,parentId:null,summary:{title:'Field Project',description:'',kind:'Project',templateName:null}}}]);
 const known=await registry.version();assert.equal(await registry.version(),known);
 const marker=vault=>new ProjectRegistry(new Workspace(workspace.root,vault),book.id).directoryOwner.access.envelope();
 assert.ok((await marker(vault)).marker);await assert.rejects(marker({...vault,key:null}),{code:'ACCESS_LOCKED'});await assert.rejects(marker({...vault,key:Buffer.alloc(32,7)}));
});
