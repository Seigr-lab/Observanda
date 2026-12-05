import {t} from './i18n/index.js';

// A lab book's saved records keep the version of their type they were saved with. Beside a
// saved type, its lab book settings find the records an update would change and move them
// onto the type as it is now. A record whose update asks for a value is left for its own page.
export function configurationTypeRecords({api,esc,draw}){
 const text=(key,args)=>t('configurationEditor',key,args);
 let target=null,found=null,busy=false,progress=null,result=null,error=null,epoch=0;
 const key=value=>JSON.stringify([value.owner.workspaceId,value.owner.notebookId,value.sectionId]);
 const request=(route,body)=>api(route,body,{adopt:false,owner:target.route});
 function reset(next){epoch++;target=next;found=null;busy=false;progress=null;result=null;error=null;}
 async function find(current){
  const records=[];let offset=0;
  for(;;){
   const page=await request('/api/research/records/type-update/pending',{workspaceId:target.owner.workspaceId,notebookId:target.owner.notebookId,sectionId:target.sectionId,offset});
   if(current!==epoch)return null;
   if(!Array.isArray(page.records)||page.next!==null&&(!Number.isSafeInteger(page.next)||page.next<=offset))throw Error(text('typeRecordsFailed'));
   records.push(...page.records);progress={found:records.length};draw?.();
   if(page.next===null)return records;offset=page.next;
  }
 }
 async function update(current){
  const ready=found.filter(item=>!item.needsValue);let updated=0;const failed=[];
  for(const item of ready){
   progress={updated,total:ready.length};draw?.();
   try{
    const saved=await request('/api/research/records/type-update/apply',{workspaceId:target.owner.workspaceId,recordId:item.recordId,storageRevision:item.storageRevision,values:{}});
    if(current!==epoch)return;if(saved.updated)updated++;
   }catch(reason){if(current!==epoch)return;failed.push({title:item.title,message:reason.message});}
  }
  result={updated,failed,needsValue:found.filter(item=>item.needsValue)};found=null;
 }
 async function run(operation){
  const current=++epoch;busy=true;error=null;draw?.();
  try{await operation(current);}catch(reason){if(current===epoch)error=reason.message||text('typeRecordsFailed');}
  finally{if(current===epoch){busy=false;progress=null;draw?.();}}
 }
 // owner: the lab book's configuration owner; route: how requests reach its store; section: the saved type.
 function view({owner,route,section,saved}){
  if(owner?.slot!=='configuration'||!owner.notebookId||!section?.value?.enabled)return '';
  const next={owner,route,sectionId:section.value.id};if(!target||key(target)!==key(next))reset(next);else target=next;
  if(!saved)return '<section class="lab-type-records"><h4>'+esc(text('typeRecords'))+'</h4><p>'+esc(text('typeRecordsSaveFirst'))+'</p></section>';
  const button=(label,command,args)=>'<button type="button" class="button" data-action="configuration-type-records" data-command="'+command+'"'+(busy?' disabled':'')+'>'+esc(text(label,args))+'</button>';
  let body='';
  if(busy)body='<p role="status">'+esc(progress?.total!==undefined?text('typeRecordsUpdating',progress):text('typeRecordsFinding',{count:progress?.found??0}))+'</p>';
  else if(error)body='<p role="alert">'+esc(error)+'</p>'+button('typeRecordsFind','find');
  else if(found){
   const ready=found.filter(item=>!item.needsValue).length,asking=found.filter(item=>item.needsValue);
   body=found.length?'<p>'+esc(text('typeRecordsFound',{count:found.length}))+'</p>'+(asking.length?'<p>'+esc(text('typeRecordsNeedValue'))+'</p><ul>'+asking.map(item=>'<li>'+esc(item.title)+'</li>').join('')+'</ul>':'')+(ready?button('typeRecordsUpdate','update',{count:ready}):''):'<p role="status">'+esc(text('typeRecordsNone'))+'</p>';
  }else if(result){
   body='<p role="status">'+esc(text('typeRecordsUpdated',{count:result.updated}))+'</p>'+
    (result.failed.length?'<p role="alert">'+esc(text('typeRecordsNotUpdated'))+'</p><ul>'+result.failed.map(item=>'<li>'+esc(item.title+': '+item.message)+'</li>').join('')+'</ul>':'')+
    (result.needsValue.length?'<p>'+esc(text('typeRecordsNeedValue'))+'</p><ul>'+result.needsValue.map(item=>'<li>'+esc(item.title)+'</li>').join('')+'</ul>':'')+button('typeRecordsFind','find');
  }else body='<p>'+esc(text('typeRecordsHelp'))+'</p>'+button('typeRecordsFind','find');
  return '<section class="lab-type-records" aria-busy="'+busy+'"><h4>'+esc(text('typeRecords'))+'</h4>'+body+'</section>';
 }
 async function action(control){
  if(control.dataset.action!=='configuration-type-records')return false;if(busy||!target)return true;
  const command=control.dataset.command;
  if(command==='find')await run(async current=>{result=null;const records=await find(current);if(current===epoch)found=records;});
  else if(command==='update'&&found)await run(update);
  return true;
 }
 return {view,action,stop:()=>reset(null)};
}
