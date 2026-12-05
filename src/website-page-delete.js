// Deleting a page removes it from its website for good, unlike archiving, which keeps it to restore.
// Only a private page (an archived page or a draft) is deleted, so nothing published changes: a
// published page is archived first, which makes it private. Everything the site keeps for the page
// goes with it in one revision: its lists and their item pages, its pictures and recordings no other
// page uses, its theme and style choices, the old addresses that forwarded to it, its place in a
// group of translations and a page design taken from it. Its address is then free for a new page.
// Earlier saved versions of the website still hold the page.
import {withoutPageFeeds} from './website-dynamic-feeds.js';
import {websitePageIdentity} from './website-page-paths.js';

function withoutAssignment(book,path){
 if(!book?.pages?.[path])return book;
 const pages={...book.pages};delete pages[path];
 return {...book,pages};
}
// The page leaves its group of translations; a group of one page is no longer a group, and a group
// whose original was deleted takes its first remaining page as the original.
function withoutTranslation(discovery,id){
 if(!discovery?.translations?.some(group=>group.pages.includes(id)))return discovery;
 const translations=[];
 for(const group of discovery.translations){
  const pages=group.pages.filter(page=>page!==id);
  if(pages.length<2)continue;
  const source=pages.includes(group.source)?group.source:pages[0];
  translations.push({...group,pages,source,outdated:source===group.source?group.outdated.filter(page=>page!==id):[]});
 }
 return {...discovery,translations};
}
export async function deleteWebsitePage(store,manifest,page,{signal}={}){
 const path=page.path,id=websitePageIdentity(manifest.id,page);
 const listed=await withoutPageFeeds(store,manifest,path,signal);
 const pages=listed.pages.filter(item=>item.path!==path);
 const sources=[...new Map(pages.flatMap(item=>item.placements.map(({id,revision})=>[id,{id,revision}]))).values()];
 const discovery=withoutTranslation(listed.discovery,id);
 const kept=new Set([...pages.flatMap(item=>[...(item.pictures??[]),...(item.recordings??[])]),...Object.values(listed.pictureStyles??{}).flat(),discovery?.socialImage,discovery?.siteIcon].filter(Boolean));
 const files=listed.files.filter(file=>file.name!==path&&(!file.picture&&!file.recording||kept.has(file.name)));
 const candidate={...listed,pages,sources,files:await store.siteAssets(files,sources,pages,{previous:manifest})};
 if(discovery)candidate.discovery=discovery;
 if(listed.feeds)candidate.feeds=listed.feeds.map(feed=>feed.shellHost===path?{...feed,shellHost:null}:feed);
 if(listed.themeBook)candidate.themeBook=withoutAssignment(listed.themeBook,path);
 if(listed.styleBook)candidate.styleBook=withoutAssignment(listed.styleBook,path);
 if(listed.pageDesigns)candidate.pageDesigns=listed.pageDesigns.filter(design=>design.source!==path);
 if(listed.forwards)candidate.forwards=listed.forwards.filter(row=>row.page!==id);
 await store.assertSources(candidate);
 return store.present(await store.commit(candidate,{signal}),'index.html',{signal});
}
