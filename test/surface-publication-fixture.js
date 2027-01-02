// A website with one page that shows a record holding 3D surface figures, made by the
// conversion and the file store the application uses. Everything is written below the
// ignored test/run folder of the repository.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {Workspace} from '../src/storage.js';
import {closeIdleMutationFiles} from '../src/mutation-files.js';
import {WebsiteFileStore,websiteSourceId} from '../src/website-file-store.js';
import {setPlacementPresentation,placementPresentationOptions} from '../src/website-file-placements.js';
import {convertPublicationRecord} from '../src/publication-conversion-render.js';
import {RetainedFigureDocuments} from '../src/retained-figure-document.js';
import {retainSurfaceFigure} from '../src/surface-figure-document.js';
import {contentBuffer} from '../src/file-content.js';
import {upgradeNotebook} from '../src/model.js';
import {labBookContent} from './lab-book-fixture.js';
import {exampleFigure,exampleSurface} from './surface-viewer-fixture.js';

const work=path.join(path.dirname(fileURLToPath(import.meta.url)),'run','surface-publish','work');
export const surfacePage=(language='en')=>'<!doctype html><html lang="'+language+'"><head><meta charset="utf-8"><title>Garden notes</title></head><body><main><h1>Garden notes</h1></main></body></html>';
// A figure with its own ids, so that several can stand in one record.
export function namedFigure(title,surfaces,{description='',note='',view={}}={}){
 const own=surfaces.map(surface=>({...structuredClone(surface),id:randomUUID()}));
 return {...exampleFigure(title,own,view),id:randomUUID(),description,note};
}
export const wideSheet=()=>exampleSurface(1,'Whole garden',150,150,(x,y)=>20+Math.sin(x*1.37)+Math.cos(y*2.11));
// A record with the given complete figures; the values live in `storage`, as in a lab book.
export async function surfaceRecord(figures,change=()=>{}){
 const files=new Map(),storage={async readMetadata(name){return files.get(name)??null;},async writeMetadata(name,text){files.set(name,text);}};
 const book=upgradeNotebook(labBookContent('Garden notes')),record=book.entries.find(entry=>entry.share),owner=new RetainedFigureDocuments(storage);
 record.figures=[];for(const figure of figures)record.figures.push(await retainSurfaceFigure(owner,figure));
 record.sections=[];record.body='Notes about the garden.';record.sharePdf=true;book.notebooks.find(item=>item.id===record.notebookId).sharePdf=true;change(record);
 return {storage,book,record,convert:(options={})=>convertPublicationRecord(storage,book,record,options)};
}
export async function surfaceStore(){
 await mkdir(work,{recursive:true});const root=await mkdtemp(path.join(work,'site-'));await mkdir(path.join(root,'.observanda'));
 const store=new WebsiteFileStore(new Workspace(root,{id:randomUUID(),key:randomBytes(32)}));
 return {store,async close(){await closeIdleMutationFiles();await rm(root,{recursive:true,force:true,maxRetries:12,retryDelay:150});}};
}
export async function surfaceSite(store,source,{language='en',target='website'}={}){
 const {book,record}=source,provenance={workspaceId:book.id,notebookId:record.notebookId,recordId:record.id},sourceId=websiteSourceId({...provenance,target}),siteId=randomUUID();let saved,page;
 const publish=async()=>{const token=await store.beginSourceUpdate({sourceId,target});return saved=await store.putSource({sourceId,target,title:record.title,...await source.convert({target})},{token});};
 await publish();
 page=await store.importFiles(siteId,{name:'Garden notes',files:new Map([['index.html',surfacePage(language)],['style.css','']])});
 page=await store.insertSource(siteId,{expectedRevision:page.site.revision,path:'index.html',sourceId,sourceRevision:saved.revision});
 const pin=()=>({expectedRevision:page.site.revision,path:'index.html',sourceId,sourceRevision:saved.revision,ordinal:0});
 return {siteId,sourceId,pin,get page(){return page;},set page(value){page=value;},get source(){return saved;},
  async publish(){await publish();return page=await store.open(siteId);},
  options:()=>placementPresentationOptions(store,siteId,pin()),
  async present(values){return page=await setPlacementPresentation(store,siteId,{...pin(),presentation:'full',...values});},
  async exported(){const {files}=await store.export(siteId,{expectedRevision:page.site.revision}),result=new Map();for(const [name,content] of files)result.set(name,await contentBuffer(content));return result;}
 };
}
