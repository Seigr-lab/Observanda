import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {agentServerFixture,result} from './agent-server-fixture.js';
import {AgentKeyStore} from '../src/security/agent-keys.js';
import {AGENT_APP_GUIDE} from '../src/agent-app-guide.js';

// A "{name}" string takes the earlier value as it is; "{name}" inside text is replaced.
function fill(value,values){
 const known=name=>{assert.ok(Object.hasOwn(values,name),'No earlier step gives '+name+'.');return values[name];};
 if(typeof value==='string'){const whole=/^\{([A-Za-z]+)\}$/.exec(value);return whole?known(whole[1]):value.replace(/\{([A-Za-z]+)\}/g,(_,name)=>known(name));}
 if(Array.isArray(value))return value.map(item=>fill(item,values));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,fill(item,values)]));
 return value;
}

test('every command in the published agent guide works as documented, in order, against the app',{timeout:600000},async t=>{
 const f=await agentServerFixture(t),store=new AgentKeyStore(f.device.file+'.agents');
 const workspaceId=(await result(await f.owner('/api/workspace/read/start',{}))).metadata.id;
 const key=(await store.create({name:'Guide agent',workspaceId,scope:{kind:'workspace'},access:'write'})).key;
 const app=(command,options)=>f.agent('/api/v1/agent/app/'+command,options);
 assert.equal(new Set(AGENT_APP_GUIDE.map(step=>step.id)).size,AGENT_APP_GUIDE.length);
 // The installed app publishes the guide with the command it explains.
 const description=await result(await f.agent('/api/v1/openapi.json')),operations=description.paths['/api/v1/agent/app/{command}'];
 // The whole guide is at the top of the description; each method carries its own steps, and none an empty list.
 assert.deepEqual(description.info['x-observanda-guide'].map(step=>step.id),AGENT_APP_GUIDE.map(step=>step.id));assert.match(description.info.description,/x-observanda-guide/);
 for(const method of ['GET','POST']){
  const steps=AGENT_APP_GUIDE.filter(step=>step.method===method),published=operations[method.toLowerCase()]['x-observanda-guide'];
  if(steps.length){assert.deepEqual(published.map(step=>step.id),steps.map(step=>step.id));assert.match(operations[method.toLowerCase()].description,/x-observanda-guide lists the main commands/);}
  else{assert.equal(published,undefined);assert.match(operations[method.toLowerCase()].description,/at the top of this description/);}
 }
 for(const step of AGENT_APP_GUIDE)assert.ok(Object.values(operations).some(operation=>(operation['x-observanda-guide']??[]).some(item=>item.id===step.id&&item.command===step.command)),step.id);
 const project=await f.createProject('Field trials'),book=await f.createBook(project.projectId,'Coil measurements');
 const record=await result(await f.agent('/api/v1/agent/records/create',{key,data:{projectId:project.projectId,labBookId:book.labBookId,record:{type:'experiment',title:'Coil test',status:'completed'}}}));
 // A record starts as a draft, and a draft never reaches a website: the guide's record is a finished one.
 // The lab book has its own record types: a release whose Tracks field lists recordings.
 const field=(key,label,type,extra={})=>({key,label,type,unit:'',required:false,choices:[],...extra});
 const recording={id:randomUUID(),profileId:null,key:'recording',label:'Recording',description:'',enabled:true,fields:[field('length','Length','text',{format:'duration'})]};
 const release={id:randomUUID(),profileId:null,key:'release',label:'Release',description:'',enabled:true,fields:[field('tracks','Tracks','records',{recordType:'recording'})]};
 const labBook=(route,data)=>f.owner('/api/projects/'+project.projectId+'/lab-books/'+book.labBookId+'/'+route,data);
 const owner={workspaceId:(await result(await labBook('workspace/read/start',{}))).metadata.id,projectId:project.projectId,notebookId:book.labBookId,slot:'configuration'};
 const opened=await result(await labBook('research/configurations/open',owner));
 const drafted=await result(await labBook('research/configurations/change',{...owner,configurationPin:opened.configurationPin,draftId:null,expectedRevision:null,commandId:randomUUID(),operations:[{type:'append',collection:'sections',value:recording},{type:'append',collection:'sections',value:release}]}));
 await result(await labBook('research/configurations/save',{...owner,configurationPin:opened.configurationPin,draftId:drafted.draft.id,expectedRevision:drafted.draft.revision,commandId:randomUUID()}));
 const album=await result(await labBook('research/records/lists/create',{workspaceId:owner.workspaceId,notebookId:book.labBookId,profileId:null,recordType:'release',title:'Girth',occurredOn:'2026-12-06',values:{}}));
 const values={projectId:project.projectId,labBookId:book.labBookId,recordId:record.id,newId:randomUUID(),recordTypeKey:'recording',listOwnerId:album.record.id,listFieldKey:'tracks',
  commandId:randomUUID(),categoryId:randomUUID(),itemId:randomUUID(),equipmentId:randomUUID(),supplierId:randomUUID(),purchaseId:randomUUID(),lineId:randomUUID(),chargeId:randomUUID()};
 // Each inventory change names the entity it changed; the next change takes a new command id.
 const changed=(reply,id)=>{assert.equal(reply.workspaceId,workspaceId);assert.equal(reply.replayed,false);const entity=reply.entities.find(item=>item.id===id);assert.ok(entity,id);values.commandId=randomUUID();return entity;};
 const stockItem=reply=>{const item=changed(reply,values.itemId);values.itemRevision=item.revision;return item;};
 const site=reply=>{values.siteRevision=reply.site.revision;};
 // One check per guide step: a step added to the guide without a check fails here.
 const checks={
  'lab-book-start':reply=>{assert.notEqual(reply.metadata.id,workspaceId);values.workspaceId=reply.metadata.id;},
  'record-read':reply=>{const entry=reply.book.entries.find(item=>item.id===values.recordId);assert.equal(entry.title,'Coil test');assert.deepEqual(entry.attachments,[]);assert.match(reply.recordRevisions[values.recordId],/^[a-f0-9]{64}$/);},
  'record-share-read':reply=>{assert.equal(reply.value.value,false);values.valueRevision=reply.revision;},
  'record-share-save':async()=>{
   const read=AGENT_APP_GUIDE.find(step=>step.id==='record-share-read');
   assert.equal((await result(await app(fill(read.command,values),{key,data:fill(read.body,values)}))).value.value,true);
  },
  // The guide's record has a built-in type, so it has no type version to move onto.
  'record-type-review':reply=>{assert.equal(reply.recordId,values.recordId);assert.equal(reply.state,'none');values.storageRevision=reply.storageRevision;},
  'record-type-update':reply=>{assert.equal(reply.updated,false);assert.equal(reply.state,'none');assert.equal(reply.storageRevision,values.storageRevision);},
  'record-of-type-create':reply=>{assert.deepEqual(reply.record,{workspaceId:values.workspaceId,kind:'record',id:reply.record.id});assert.equal(reply.title,'Opening');values.listedRecord=reply.record;},
  // The release's Tracks list starts empty.
  'record-list-read':reply=>{assert.equal(reply.value.value,null);values.listRevision=reply.revision;},
  // The whole list is sent each time; null empties it again.
  'record-list-save':async()=>{
   const read=AGENT_APP_GUIDE.find(step=>step.id==='record-list-read'),save=AGENT_APP_GUIDE.find(step=>step.id==='record-list-save');
   const current=await result(await app(fill(read.command,values),{key,data:fill(read.body,values)}));assert.deepEqual(current.value.value,[values.listedRecord]);
   await result(await app(fill(save.command,values),{key,data:{...fill(save.body,values),expectedRevision:current.revision,value:{value:null}}}));
   const emptied=await result(await app(fill(read.command,values),{key,data:fill(read.body,values)}));assert.equal(emptied.value.value,null);
   await result(await app(fill(save.command,values),{key,data:{...fill(save.body,values),expectedRevision:emptied.revision}}));
  },
  'record-list-entries':reply=>{assert.deepEqual(reply.entries.map(({id,state,title,typeLabel,duration,website,pdf})=>({id,state,title,typeLabel,duration,website,pdf})),[{id:values.listedRecord.id,state:'present',title:'Opening',typeLabel:'Recording',duration:'4:12',website:false,pdf:false}]);},
  'workspace-start':reply=>{assert.equal(reply.metadata.id,workspaceId);values.rootWorkspaceId=reply.metadata.id;},
  // The workspace inventory keeps stock at the workspace's projects, here the guide's project.
  'inventory-places':reply=>{assert.equal(reply.workspaceId,workspaceId);assert.equal(reply.workspace,true);assert.deepEqual(reply.places,[{id:values.projectId,title:'Field trials',parentId:null}]);},
  'inventory-category-save':reply=>{const category=changed(reply,values.categoryId);assert.equal(category.type,'category');assert.equal(category.data.name,'Electronic parts');values.categoryRevision=category.revision;},
  'inventory-item-create':reply=>{
   const item=stockItem(reply);assert.equal(item.type,'resource');assert.equal(item.data.categoryId,values.categoryId);
   assert.deepEqual(reply.entities.filter(entity=>entity.type==='movement').map(entity=>[Number(entity.data.delta),entity.data.projectId]),[[100,null]]);
  },
  'inventory-item-save':reply=>{const item=stockItem(reply);assert.equal(item.data.location,'Drawer B1');},
  'inventory-stock-transfer':reply=>{stockItem(reply);assert.deepEqual(reply.entities.filter(entity=>entity.type==='stock-transfer').map(entity=>[entity.data.fromProjectId,entity.data.toProjectId,Number(entity.data.quantity)]),[[null,values.projectId,30]]);},
  'inventory-stock-reserve':reply=>{
   stockItem(reply);const reservation=reply.entities.find(entity=>entity.type==='reservation');
   assert.equal(reservation.data.projectId,values.projectId);assert.equal(reservation.data.status,'active');values.reservationId=reservation.id;values.reservationRevision=reservation.revision;
  },
  'inventory-stock-resolve':reply=>{stockItem(reply);assert.equal(reply.entities.find(entity=>entity.id===values.reservationId).data.status,'consumed');},
  'inventory-stock-move':reply=>{stockItem(reply);assert.deepEqual(reply.entities.filter(entity=>entity.type==='movement').map(entity=>[Number(entity.data.delta),entity.data.projectId]),[[50,null]]);},
  'inventory-equipment-create':reply=>{const item=changed(reply,values.equipmentId);assert.equal(item.data.kind,'equipment');values.equipmentRevision=item.revision;},
  'inventory-assign':reply=>{const item=changed(reply,values.equipmentId);assert.equal(item.data.placementId,values.projectId);assert.ok(reply.entities.some(entity=>entity.type==='asset-transfer'&&entity.data.toProjectId===values.projectId));values.equipmentRevision=item.revision;},
  'inventory-items':reply=>{assert.equal(reply.workspaceId,workspaceId);assert.deepEqual(reply.items.map(item=>item.id).sort(),[values.itemId,values.equipmentId].sort());assert.equal(reply.total,2);},
  'inventory-item':reply=>{assert.equal(reply.entity.id,values.itemId);assert.equal(reply.entity.revision,values.itemRevision);assert.equal(reply.entity.data.location,'Drawer B1');},
  // 100 opening, 30 to the project, 12 of them used, 50 received centrally.
  'inventory-stock':reply=>{
   const held=Object.fromEntries(reply.items[0].locations.map(row=>[row.projectId??'central',[Number(row.physical),Number(row.reserved),Number(row.available)]]));
   assert.deepEqual(held,{central:[120,0,120],[values.projectId]:[18,0,18]});
  },
  'inventory-ledger':reply=>{assert.equal(reply.total,4);assert.deepEqual(reply.items.map(item=>item.type).sort(),['movement','movement','movement','stock-transfer']);},
  'inventory-dashboard':reply=>{
   const item=reply.items.find(row=>row.key===values.itemId),label=id=>item.holdings.find(row=>row.projectId===id)?.label;
   assert.equal(label(values.projectId),'Field trials');assert.match(label(null),/ \/ Central stock$/);
  },
  'inventory-discovery':reply=>{assert.deepEqual(reply.items.map(item=>[item.key,item.title]),[[values.equipmentId,'Bench oscilloscope']]);},
  'inventory-labels':reply=>{assert.deepEqual(reply.items.map(item=>item.title).sort(),['10 kΩ resistor','Electronic parts'].sort());assert.deepEqual(reply.missing,[]);},
  'inventory-supplier-save':reply=>{const supplier=changed(reply,values.supplierId);assert.equal(supplier.type,'supplier');assert.equal(supplier.data.currency,'NOK');},
  'inventory-purchase-save':reply=>{const purchase=changed(reply,values.purchaseId);assert.equal(purchase.type,'purchase');assert.equal(purchase.data.status,'ordered');values.purchaseRevision=purchase.revision;},
  // 150 of the 200 ordered resistors arrive at the guide's project, as a receipt that names its purchase line.
  'inventory-purchase-receive':reply=>{
   const purchase=changed(reply,values.purchaseId);assert.equal(purchase.data.status,'partly-received');assert.equal(Number(purchase.data.lines[0].received),150);values.purchaseRevision=purchase.revision;
   const receipt=reply.entities.find(entity=>entity.type==='movement');assert.deepEqual([Number(receipt.data.delta),receipt.data.projectId,receipt.data.receipt],[150,values.projectId,{purchaseId:values.purchaseId,lineId:values.lineId}]);
   const item=reply.entities.find(entity=>entity.id===values.itemId);assert.ok(item);values.itemRevision=item.revision;
  },
  'inventory-items-by-supplier':reply=>{assert.deepEqual(reply.items.map(item=>item.id),[values.itemId]);assert.equal(reply.total,1);},
  'inventory-costs':reply=>{
   const [item]=reply.items;assert.equal(item.id,values.itemId);
   assert.deepEqual(item.costs.map(row=>[row.currency,Number(row.quantity),Number(row.amount),Number(row.average)]),[['NOK',150,67.5,0.45]]);
   assert.equal(item.last.supplierId,values.supplierId);assert.equal(item.last.partNumber,'CF14-10K');assert.deepEqual(item.suppliers.map(row=>row.title),['Component shop']);
  },
  'inventory-supplier':reply=>{
   assert.deepEqual(reply.items.map(item=>[item.id,item.title]),[[values.itemId,'10 kΩ resistor']]);assert.equal(reply.purchases,1);
   assert.deepEqual(reply.totals.map(row=>[row.currency,Number(row.lines),Number(row.charges),Number(row.total)]),[['NOK',67.5,79,146.5]]);
  },
  'inventory-spending':reply=>{assert.deepEqual(reply.periods.map(row=>[row.period,row.currency,Number(row.total)]),[['2026-12','NOK',146.5]]);assert.deepEqual(reply.suppliers.map(row=>row.supplier),['Component shop']);},
  // 30 transferred and 150 received at the project, 12 used there, at 0.45 each.
  'inventory-place-costs':reply=>{
   const item=reply.items.find(row=>row.id===values.itemId);assert.deepEqual([Number(item.in),Number(item.used)],[180,12]);
   assert.deepEqual(item.values.map(row=>[row.currency,Number(row.in),Number(row.used)]),[['NOK',81,5.4]]);
  },
  // The equipment goes with its own placement history; the item can no longer be read.
  'inventory-item-delete':async reply=>{
   assert.equal(reply.workspaceId,workspaceId);assert.equal(reply.replayed,false);assert.deepEqual(reply.entities,[]);values.commandId=randomUUID();
   assert.ok(reply.removedIds.includes(values.equipmentId));assert.equal(reply.removedIds.length,2,'the item and its one placement change');
   assert.equal((await app('modules/item',{key,data:{workspaceId,id:values.equipmentId}})).status,404);
  },
  // The resistor moves wholly to the guide's project: its central stock follows as a transfer, its history stays.
  'inventory-items-move':async reply=>{
   assert.equal(reply.workspaceId,workspaceId);assert.equal(reply.complete,true);assert.deepEqual(reply.moved,[{sourceId:values.itemId,id:values.itemId}]);values.commandId=randomUUID();
   const stock=AGENT_APP_GUIDE.find(step=>step.id==='inventory-stock'),held=(await result(await app(stock.command,{key,data:fill(stock.body,values)}))).items[0].locations.filter(row=>Number(row.physical)!==0);
   assert.deepEqual(held.map(row=>[row.projectId,Number(row.physical)]),[[values.projectId,288]]);
   const item=(await result(await app('modules/item',{key,data:{workspaceId,id:values.itemId}}))).entity;assert.equal(item.data.projectId,values.projectId);values.itemRevision=item.revision;
  },
  'website-session':reply=>{assert.deepEqual(reply.sites,[]);},
  'website-create':reply=>{assert.equal(reply.site.name,'Lab results');values.siteId=reply.site.id;site(reply);},
  'website-list':reply=>{assert.deepEqual(reply.items.map(item=>[item.id,item.name]),[[values.siteId,'Lab results']]);assert.equal(reply.items[0].revision,values.siteRevision);},
  'website-page-create':reply=>{assert.equal(reply.path,'results.html');assert.ok(reply.site.pages.some(page=>page.path==='results.html'&&page.title==='Results'&&!page.draft));site(reply);},
  'website-open':reply=>{
   assert.equal(reply.path,'results.html');assert.equal(reply.site.revision,values.siteRevision);
   values.html=reply.html.replace('</main>','<p>Measured by an agent.</p></main>');assert.notEqual(values.html,reply.html);values.css=reply.css+'\np{margin:0}';
  },
  'website-save':reply=>{assert.match(reply.html,/Measured by an agent\./);assert.match(reply.css,/p\{margin:0\}/);assert.notEqual(reply.site.revision,values.siteRevision);site(reply);},
  'website-feed-save':reply=>{assert.ok(reply.feedId);values.feedId=reply.feedId;assert.notEqual(reply.site.revision,values.siteRevision);site(reply);},
  'website-feed-read':reply=>{
   assert.equal(reply.revision,values.siteRevision);
   assert.deepEqual(reply.feeds.map(feed=>[feed.id,feed.heading,feed.template,feed.layout,feed.pageSize]),[[values.feedId,'Experiments','full','list',12]]);
   assert.deepEqual(reply.feeds[0].criteria,{recordType:'experiment',sort:'title-asc'});
  },
  'website-library-search':reply=>{const item=reply.items.find(row=>row.title==='Coil test');assert.ok(item);assert.equal(item.recordType,'experiment');values.sourceId=item.id;values.sourceRevision=item.revision;},
  'website-insert-records':reply=>{assert.match(reply.html,/Coil test/);assert.notEqual(reply.site.revision,values.siteRevision);site(reply);},
  'website-saved-search-save':reply=>{assert.equal(reply.id,values.newId);assert.equal(reply.name,'Experiments');assert.equal(reply.criteria.recordType,'experiment');},
  'website-saved-search-list':reply=>{assert.deepEqual(reply.items.map(item=>[item.id,item.name]),[[values.newId,'Experiments']]);assert.equal(reply.next,null);},
  'website-pictures-list':reply=>{assert.deepEqual(reply.items,[]);assert.equal(reply.total,0);assert.equal(reply.next,null);assert.equal(reply.revision,values.siteRevision);},
  'website-logo':reply=>{assert.equal(reply.path,'index.html');assert.deepEqual(reply.websiteLogos,[]);assert.deepEqual(reply.websiteLogoOptions,{place:'name',height:null});site(reply);},
  'website-addresses':reply=>{assert.deepEqual(reply.forwards,[]);assert.equal(reply.notFound,null);assert.equal(typeof reply.publicAddress,'boolean');assert.equal(reply.revision,values.siteRevision);},
  // A website starts with its Scripts switch off and no script files; the module is off by default.
  // No Cloudflare connection in this app and no destination yet: nothing but the website's settings.
  'website-scripts':reply=>{assert.equal(reply.enabled,false);assert.deepEqual(reply.origins,[]);assert.deepEqual(reply.files,[]);assert.deepEqual(reply.addresses,[]);assert.equal(reply.module,false);assert.equal(reply.revision,values.siteRevision);},
  'website-cloudflare':reply=>{assert.deepEqual(reply.settings,{zone:null,purgeAfterPublish:false,analyticsSite:null});assert.deepEqual(reply.connection,{connected:false,state:null});assert.equal(reply.address,null);assert.equal(reply.zone,null);assert.equal(reply.recent,null);assert.equal(reply.revision,values.siteRevision);},
  // The reviewed change is applied with the same body and the review's id: the page is archived, then deleted for good.
  'website-page-lifecycle':async reply=>{
   assert.equal(reply.action,'archive');assert.equal(reply.path,'results.html');assert.ok(reply.items.some(row=>row.kind==='page'));
   const body={siteId:values.siteId,path:'results.html'},change=async action=>{
    const review=await result(await app('website-files/page/review-lifecycle',{key,data:{...body,expectedRevision:values.siteRevision,action}}));
    site(await result(await app('website-files/page/apply-lifecycle',{key,data:{...body,expectedRevision:values.siteRevision,action,reviewId:review.reviewId}})));
   };
   await change('archive');
   assert.deepEqual((await result(await app('website-files/page/archive-list',{key,data:{siteId:values.siteId,expectedRevision:values.siteRevision}}))).items.map(row=>row.path),['results.html']);
   await change('delete');
   assert.equal((await result(await app('website-files/page/archive-list',{key,data:{siteId:values.siteId,expectedRevision:values.siteRevision}}))).total,0);
  },
  'website-publish-target':reply=>{assert.equal(reply.kind,'choose');},
  'website-destination':reply=>{assert.equal(reply.configured,false);},
  // No GitHub account is connected here, so the check reports that instead of failing.
  'website-destination-check':reply=>{assert.equal(reply.account,null);assert.equal(reply.repository,null);assert.ok(['GITHUB_RECONNECT','PUBLISH_AUTH'].includes(reply.problem));assert.ok(!Number.isNaN(Date.parse(reply.checkedAt)));},
  'pdf-list':reply=>{assert.deepEqual(reply.items,[]);assert.equal(reply.next,null);}
 };
 const ran=[];
 for(const step of AGENT_APP_GUIDE){
  assert.ok(checks[step.id],'The guide step '+step.id+' has no check in this test.');
  const command=fill(step.command,values),body=fill(step.body,values);
  const reply=await result(await app(command,step.method==='GET'?{key}:{key,data:body??{}}),200);
  await checks[step.id](reply);ran.push(step.id);
 }
 // No check is left for a step the guide no longer has.
 assert.deepEqual(Object.keys(checks),ran);
});
