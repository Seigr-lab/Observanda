import {parse} from 'parse5';
import {AppError} from './errors.js';
import {attr,descendants} from './website-migration-views.js';
import {embedProvider,embedProviders,formTarget} from './web/website-outgoing.js';

// What the public pages of a website send to or load from other websites, for the review before
// publishing: each form with the address its answers go to and its fields, and the videos, music
// players and maps of each page, counted per provider. A list's later pages are published with the
// page the list is placed on, so they are counted with it. Draft and archived pages are not
// published, so they are not listed.
export async function websiteOutgoing(store,siteId,{expectedRevision,signal}){
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision),items=[];
  for(const page of manifest.pages.filter(row=>!row.draft&&!row.archived)){
   const lists=new Set((manifest.feeds??[]).filter(feed=>feed.path===page.path).map(feed=>feed.id)),embeds=new Map();
   for(const file of manifest.files.filter(row=>row.name===page.path||lists.has(row.feedPage))){
    signal?.throwIfAborted();
    for(const node of descendants(parse(await store.readText(file,{signal})))){
     // A form that only closes its dialog window sends nothing anywhere.
     if(node.tagName==='form'&&!node.attrs.some(attr=>attr.name==='method'&&attr.value.toLowerCase()==='dialog')){
      const action=attr(node,'action'),fields=[...descendants(node)].filter(child=>['input','textarea','select'].includes(child.tagName)&&!['submit','button','hidden'].includes(attr(child,'type'))).length;
      items.push({kind:'form',path:page.path,title:page.title??'',target:action?formTarget(action):null,fields});
     }
     const provider=embedProvider(attr(node,'data-embed-src'));
     if(provider){
      const known=embeds.get(provider);
      if(known){known.count++;delete known.name;}
      else{const item={kind:'embed',path:page.path,title:page.title??'',provider:embedProviders[provider].name,count:1,name:attr(node,'data-embed-title')??''};embeds.set(provider,item);items.push(item);}
     }
     if(items.length>=500)throw new AppError('LIMIT');
    }
   }
  }
  return {revision:manifest.revision,items};
 },{signal});
}
