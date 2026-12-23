import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {activityNames} from '../src/web/activity-names.js';

const catalogue=name=>readFile(new URL('../src/web/locales/en/'+name+'.json',import.meta.url),'utf8').then(JSON.parse);

test('website work is named for what it does, never as workspace work',async()=>{
 const catalogues={activity:await catalogue('activity'),websiteFiles:await catalogue('websiteFiles'),storageProgress:await catalogue('storageProgress'),recordSaveProgress:await catalogue('recordSaveProgress')};
 const {title,stageName}=activityNames((namespace,key)=>catalogues[namespace]?.[key]??'');
 const activity=catalogues.activity;
 assert.equal(title('/api/website-files/publish'),activity.websitePublish);
 assert.equal(title('/api/website-files/publish/verify'),activity.websiteVerify);
 assert.equal(title('/api/website-files/publish/settle'),activity.websiteSettle);
 assert.equal(title('/api/website-files/plan'),activity.websitePlan);
 // Publishing one page on its own is named apart from a full publication, with its own steps.
 assert.equal(title('/api/website-files/page/plan'),activity.websitePagePlan);
 assert.equal(title('/api/website-files/page/publish'),activity.websitePagePublish);
 assert.notEqual(activity.websitePagePublish,activity.websitePublish);
 assert.equal(stageName('/api/website-files/page/publish','pagePublishSend'),catalogues.websiteFiles.pagePublishSend);
 // Opening a website used to read as opening the workspace, because only the route's last word was used.
 assert.equal(title('/api/website-files/open'),activity.websiteWork);
 assert.notEqual(title('/api/website-files/open'),activity.open);
 assert.equal(stageName('/api/website-files/publish','remoteLiveCheck'),catalogues.websiteFiles.remoteLiveCheck);
 // Without the website catalogue loaded, a step is named by its work.
 const bare=activityNames((namespace,key)=>namespace==='websiteFiles'?'':catalogues[namespace]?.[key]??'');
 assert.equal(bare.stageName('/api/website-files/publish','remoteLiveCheck'),activity.websitePublish);
 // Other work keeps its names.
 assert.equal(title('/api/projects/create'),activity.createProject);
 assert.equal(title('/api/unknown'),activity.operation);
});
