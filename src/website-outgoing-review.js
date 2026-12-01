import {parse} from 'parse5';
import {AppError} from './errors.js';
import {attr,descendants} from './website-migration-views.js';
import {embedProvider,embedProviders,formTarget} from './web/website-outgoing.js';

// What the public pages of a website send to or load from other websites, for the review before
// publishing: each form with the address its answers go to and its fields, and each video or map
// with its provider. Draft and archived pages are not published, so they are not listed.
export async function websiteOutgoing(store,siteId,{expectedRevision,signal}){
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision),items=[];
  for(const page of manifest.pages.filter(row=>!row.draft&&!row.archived)){
   signal?.throwIfAborted();
   const file=manifest.files.find(row=>row.name===page.path);if(!file)continue;
   for(const node of descendants(parse(await store.readText(file,{signal})))){
    if(node.tagName==='form'){
     const action=attr(node,'action'),fields=[...descendants(node)].filter(child=>['input','textarea','select'].includes(child.tagName)&&!['submit','button','hidden'].includes(attr(child,'type'))).length;
     items.push({kind:'form',path:page.path,title:page.title??'',target:action?formTarget(action):null,fields});
    }
    const source=attr(node,'data-embed-src'),provider=embedProvider(source);
    if(provider)items.push({kind:'embed',path:page.path,title:page.title??'',provider:embedProviders[provider].name,name:attr(node,'data-embed-title')??''});
    if(items.length>=500)throw new AppError('LIMIT');
   }
  }
  return {revision:manifest.revision,items};
 },{signal});
}
