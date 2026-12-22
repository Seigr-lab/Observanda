import {AppError} from './errors.js';
import {websiteLocalURL} from './website-file-policy.js';
import {imageCandidates} from './web/website-image-candidates.js';

// The pictures a website holds, each with the pages and stylesheets that use it, for choosing a
// picture already in the site instead of adding it again. Pictures of lab book content belong to
// their placements and are not listed. Pictures added in the editor leave the site when nothing
// uses them, so every listed picture is in use or was brought in with the site's files. A picture
// saved in several sizes is one item: its largest size, with all sizes for a srcset.
const pictureName=/\.(?:png|jpe?g|webp|gif|avif|svg)$/i;
// A page saved before sizes were recorded, or brought in with the site's files, is read for its srcset lists.
async function pageSizes(store,page,file,signal){
 if(page.pictureSets)return page.pictureSets;
 if(!file||!(file.references??[]).some(ref=>pictureName.test(ref.name)))return [];
 const html=await store.readText(file,{signal}),sets=[];
 for(const match of html.matchAll(/<img\b[^>]*?\ssrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)){
  const sizes=(imageCandidates(match[1]??match[2])??[]).map(({url,descriptor})=>[websiteLocalURL(url,page.path),Number.parseInt(descriptor,10)]).filter(([name,width])=>name&&pictureName.test(name)&&width>0).sort((a,b)=>a[1]-b[1]);
  if(sizes.length>1)sets.push(sizes);
 }
 return sets;
}
// The pictures saved in several sizes: for each largest size, all its sizes [name, width] from the
// smallest; and every smaller size, which is shown and removed with its largest.
export async function pictureSizeSets(store,manifest,signal){
 const stored=new Map(manifest.files.map(file=>[file.name,file])),sizes=new Map(),smaller=new Set();
 // A list of sizes counts only while all its files are still in the site.
 for(const page of manifest.pages)if(!page.archived)for(const set of await pageSizes(store,page,stored.get(page.path),signal)){if(!set.every(([name])=>stored.has(name)))continue;const largest=set.at(-1)[0];sizes.set(largest,set);for(const [name] of set.slice(0,-1))smaller.add(name);}
 return {sizes,smaller};
}
export async function websitePictureLibrary(store,siteId,{expectedRevision,offset=0,limit=60,signal}){
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>120)throw new AppError('INVALID');
 return store.scope(async()=>{
  const manifest=await store.current(siteId,expectedRevision);
  // Use is read from the references each page and stylesheet records when it is stored, so pictures
  // of imported pages (anywhere in the site, not only pictures/) are found as well as editor pictures.
  const stored=new Map(manifest.files.map(file=>[file.name,file])),pages=new Map(),styles=new Map(Object.entries(manifest.pictureStyles??{}).map(([sheet,names])=>[sheet,new Set(names)]));
  for(const page of manifest.pages)if(!page.archived)for(const name of new Set([...(page.pictures??[]),...(stored.get(page.path)?.references??[]).map(ref=>ref.name)])){
   if(!pictureName.test(name))continue;if(!pages.has(name))pages.set(name,[]);pages.get(name).push({path:page.path,title:page.title??''});
  }
  for(const file of manifest.files)if(file.name.endsWith('.css'))for(const ref of file.references??[])if(pictureName.test(ref.name)){if(!styles.has(file.name))styles.set(file.name,new Set());styles.get(file.name).add(ref.name);}
  const {sizes,smaller}=await pictureSizeSets(store,manifest,signal);
  const files=manifest.files.filter(file=>pictureName.test(file.name)&&!file.sourceId&&!file.download&&(!smaller.has(file.name)||sizes.has(file.name))).sort((a,b)=>a.name.localeCompare(b.name));
  const items=files.slice(offset,offset+limit).map(file=>({name:file.name,size:file.size,pages:pages.get(file.name)??[],styles:[...styles].filter(([,names])=>names.has(file.name)).map(([sheet])=>sheet),...(sizes.has(file.name)?{sizes:sizes.get(file.name).map(([name,width])=>({name,width}))}:{}),draft:Boolean(file.draft),...(file.label?{label:file.label}:{})}));
  signal?.throwIfAborted();
  return {revision:manifest.revision,items,total:files.length,next:offset+limit<files.length?offset+limit:null};
 },{signal});
}
