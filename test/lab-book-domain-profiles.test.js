import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {laboratoryProfiles,profileById,enableProfile,upgradeProfile} from '../src/web/laboratory/catalog.js';
import {laboratoryModules} from '../src/web/laboratory/modules.js';
import {validConfiguration,templateFrom,validTemplate} from '../src/web/notebook-schema.js';
import {fieldValueErrors} from '../src/web/custom-fields.js';
import {activityContext} from '../src/web/record-activity.js';
// Lab book profile text is a deferred catalogue; these checks read profiles directly.
import '../src/web/i18n/catalogues/labBookProfiles.js';

const digest=length=>'0123456789abcdef'.repeat(8).slice(0,length);
// One plausible value for every field, exact formats included.
function sample(field){
 if(field.type==='select')return field.choices[0];
 if(field.type==='number')return '42';
 if(field.type==='date')return '2026-11-11';
 if(field.type==='records')return [{workspaceId:randomUUID(),kind:'record',id:randomUUID()}];
 return {'sha-256':digest(64),'sha-512':digest(128),identifier:'ID-0001/rev.A',uri:'https://example.org/item',duration:'4:12',isrc:'USRC17607839',iswc:'T-034.524.680-1'}[field.format]??'Recorded text';
}
// A lab book of one profile, with one record of every section linked to a subject record.
function book(id){
 const configuration={profiles:[],sections:[]};enableProfile(configuration,id,true);assert.ok(validConfiguration(configuration),id);
 const notebook={id:randomUUID(),projectId:null,title:'Book',configuration},entries=configuration.sections.map(section=>{
  const template=templateFrom(section);template.values=Object.fromEntries(section.fields.map(f=>[f.key,sample(f)]));
  assert.ok(validTemplate(template),id+' '+section.key);assert.deepEqual(fieldValueErrors(section.fields,template.values),[]);
  return {id:randomUUID(),notebookId:notebook.id,title:section.label,template,relations:[]};
 });
 return {book:{notebooks:[notebook],entries},configuration};
}

test('every profile copies into a valid lab book whose records accept a value in every field',()=>{
 for(const profile of laboratoryProfiles)book(profile.id);
 assert.deepEqual(laboratoryModules.map(m=>m.labBookType.id).sort(),laboratoryProfiles.map(p=>p.id).sort());
});

function tracks(id,{subjects,primary,events,formats}){
 const profile=profileById(id);assert.ok(profile,id);
 assert.deepEqual(profile.tracking.subjects,subjects);assert.equal(profile.tracking.primary,primary);assert.deepEqual(profile.tracking.events,events);
 const {book:value,configuration}=book(id);
 for(const record of value.entries){
  const section=configuration.sections.find(s=>s.id===record.template.id),context=activityContext(value,record);
  assert.equal(context.subject,subjects.includes(section.key),section.key);assert.equal(context.event,events.includes(section.key),section.key);
 }
 for(const [path,format] of Object.entries(formats)){const [section,field]=path.split('/');assert.equal(profile.sections.find(s=>s.key===section).fields.find(f=>f.key===field).format,format,path);}
 return profile;
}

test('software development tracks repositories, builds, images and releases with exact identifiers and digests',()=>{
 tracks('software-development',{subjects:['repository','build','image','release'],primary:'change',events:['change','build','image','test-run','release','deployment','incident','decision'],
  formats:{'repository/url':'uri','change/base-commit':'identifier','build/sha256':'sha-256','build/sha512':'sha-512','image/sha256':'sha-256','image/sha512':'sha-512','release/version':'identifier','release/tag':'identifier','release/sha512':'sha-512','deployment/observed-sha256':'sha-256'}});
 const {book:value}=book('software-development'),build=value.entries.find(r=>r.template.label==='Build');
 assert.deepEqual(fieldValueErrors(build.template.fields,{...build.template.values,sha256:digest(63)}),['Artefact SHA-256']);
});

test('music tracks works, sessions, takes and release editions following the shared music model',()=>{
 const profile=tracks('music',{subjects:['work','session','take','release'],primary:'session',events:['session','take','derivative','listening','performance','credits','release','reflection'],
  formats:{'work/iswc':'identifier','take/file':'identifier','take/sha256':'sha-256','derivative/sha256':'sha-256','credits/isrc':'identifier','release/barcode':'identifier','release/master-sha256':'sha-256','recording/duration':'duration','recording/isrc':'isrc','recording/iswc':'iswc'}});
 // Version 2: a release lists its tracks, each a recording made once and listed on every release that carries it.
 assert.equal(profile.version,2);assert.equal(profile.introduced.sections.recording,2);assert.equal(profile.introduced.fields['release/tracks'],2);
 const release=profile.sections.find(s=>s.key==='release');
 assert.deepEqual(release.fields.find(f=>f.key==='tracks'),{key:'tracks',label:'Tracks',type:'records',unit:'',required:false,choices:[],recordType:'recording'});
 assert.deepEqual(release.fields.slice(2,5).map(f=>f.key),['released','tracks','contents']);
 // A lab book on version 1 gains the recording type and, after its own release fields, the Tracks list.
 const configuration={profiles:[],sections:[]};enableProfile(configuration,'music',true);
 const releaseSection=configuration.sections.find(s=>s.profileId==='music'&&s.key==='release');
 configuration.sections=configuration.sections.filter(s=>s.key!=='recording');releaseSection.fields=releaseSection.fields.filter(f=>f.key!=='tracks');configuration.profiles.find(p=>p.id==='music').version=1;
 const before=releaseSection.fields.map(f=>f.key);
 assert.equal(upgradeProfile(configuration,'music'),true);assert.ok(validConfiguration(configuration));
 assert.deepEqual(releaseSection.fields.map(f=>f.key),[...before,'tracks']);
 assert.deepEqual(configuration.sections.find(s=>s.profileId==='music'&&s.key==='recording').fields.map(f=>f.key),['duration','isrc','iswc','writers','performers','notes']);
 const work=profileById('music').sections.find(s=>s.key==='work');
 assert.deepEqual(work.fields.find(f=>f.key==='state').choices,['Idea','Work in progress','Session captured','Source retained','Edition selected']);
 assert.deepEqual(profileById('music').sections.find(s=>s.key==='take').fields.find(f=>f.key==='status').choices,['Kept','Alternate','Abandoned','Failed'],'failed and abandoned takes remain evidence');
});

test('historical research tracks sources, people, places and events and keeps stated text apart from readings',()=>{
 const profile=tracks('historical-research',{subjects:['source','person','place','event'],primary:'examination',events:['visit','examination','analysis','correspondence'],
  formats:{'source/reference':'identifier','source/identifier':'uri','source/copy-sha256':'sha-256','person/authority':'uri','place/gazetteer':'uri','visit/requests':'identifier','correspondence/reference':'identifier'}});
 for(const key of ['source','event']){const fields=profile.sections.find(s=>s.key===key).fields;assert.equal(fields.find(f=>f.key==='date-stated').type,'text');assert.deepEqual(fields.find(f=>f.key==='certainty').choices,['Exact','Approximate','Inferred','Unknown']);}
});

test('physical prototyping version 2 tracks devices and serial-numbered units and records firmware exactly',()=>{
 const profile=tracks('physical-prototyping',{subjects:['device','unit'],primary:'bring-up',events:['design','assembly','bring-up','rework','findings','firmware'],
  formats:{'device/part-number':'identifier','device/revision':'identifier','device/design-sha256':'sha-256','unit/serial':'identifier','unit/firmware-sha256':'sha-256','firmware/commit':'identifier','firmware/image-sha256':'sha-256','bring-up/raw-data-sha256':'sha-256','design/design-sha256':'sha-256'}});
 assert.equal(profile.version,2);
 for(const key of ['device','unit','firmware'])assert.equal(profile.introduced.sections[key],2);
 for(const key of ['design','assembly','bring-up','rework','findings'])assert.equal(profile.introduced.sections[key],1);
});

test('environmental work logs sites, taxa and occurrences on the record date, keeping precise locations in the site register',()=>{
 const profile=tracks('environmental-agricultural',{subjects:['sites','taxon'],primary:'occurrence',events:['campaigns','observations','results','occurrence'],formats:{'taxon/reference':'uri','results/raw-data-sha256':'sha-256'}});
 assert.equal(profile.version,2);
 const occurrence=profile.sections.find(s=>s.key==='occurrence').fields,site=profile.sections.find(s=>s.key==='sites').fields;
 assert.ok(!occurrence.some(f=>f.type==='date'),'an occurrence is dated by its record date and its precision');
 assert.ok(!occurrence.some(f=>f.key==='precise-location'));assert.ok(site.some(f=>f.key==='precise-location'));
 assert.ok(occurrence.find(f=>f.key==='count-type').choices.includes('Looked for, not found'),'absence is recordable');
 for(const key of ['taxon','occurrence'])assert.equal(profile.introduced.sections[key],2);
});

test('analytical and quality control version 2 reports results with uncertainty and a decision rule',()=>{
 const profile=tracks('analytical-qc',{subjects:['samples'],primary:'result',events:['runs','result','investigations'],formats:{'samples/sample-id':'identifier','methods/instrument':'identifier','runs/raw-data-sha256':'sha-256'}});
 const value=profile.sections.find(s=>s.key==='result').fields.find(f=>f.key==='value');assert.equal(value.uncertainty,'absolute');
 assert.deepEqual(fieldValueErrors([value],{value:'0.123 ± 0.004'}),[]);
 assert.equal(profile.introduced.sections.result,2);assert.equal(profile.introduced.fields['samples/field1'],1);
});

test('biosafety version 2 tracks facilities and agents and never publishes the people involved',()=>{
 const profile=tracks('biosafety-containment',{subjects:['facilities','inventory'],primary:'decontamination',events:['assessments','training','incidents','decontamination'],formats:{'facilities/equipment-id':'identifier','inventory/strain':'identifier','decontamination/cycle':'identifier'}});
 const field=(section,key)=>profile.sections.find(s=>s.key===section).fields.find(f=>f.key===key);
 for(const [section,key] of [['training','person'],['incidents','people'],['incidents','medical']])assert.equal(field(section,key).private,true,section+'/'+key);
 assert.equal(field('facilities','airflow').uncertainty,'absolute');
});

test('clinical version 2 verifies methods and quality control and never publishes participant data',()=>{
 const profile=tracks('clinical-medical',{subjects:['methods'],primary:'quality',events:['quality','eqa','reports'],formats:{'methods/instrument':'identifier','quality/lot':'identifier','eqa/round':'identifier','reports/report-version':'identifier'}});
 const field=(section,key)=>profile.sections.find(s=>s.key===section).fields.find(f=>f.key===key);
 for(const [section,key] of [['requests','participant'],['requests','consent'],['reports','communicated-to']])assert.equal(field(section,key).private,true,section+'/'+key);
 assert.equal(field('quality','observed').uncertainty,'absolute');assert.equal(profile.introduced.sections.eqa,2);
});

test('computer and IT version 2 pins environments and data by digest and tracks operated systems',()=>{
 const profile=tracks('computer-it',{subjects:['systems','datasets'],primary:'runs',events:['environments','runs','findings','change'],formats:{'environments/commit':'identifier','environments/image-sha256':'sha-256','environments/lock-sha256':'sha-256','datasets/identifier':'uri','datasets/sha256':'sha-256','runs/output-sha256':'sha-256','systems/hostname':'identifier'}});
 assert.equal(profile.sections.find(s=>s.key==='runs').fields.find(f=>f.key==='value').uncertainty,'absolute');
 assert.deepEqual(profile.sections.find(s=>s.key==='environments').fields.slice(0,2).map(f=>f.key),['field1','field2'],'version 1 fields keep their keys');
});

test('forensic version 2 keeps an unbroken chain of custody and verified acquisition digests',()=>{
 const profile=tracks('crime-forensic',{subjects:['evidence'],primary:'custody',events:['custody','acquisition','examinations','reports'],formats:{'evidence/item-id':'identifier','evidence/seal':'identifier','custody/seal':'identifier','acquisition/sha256':'sha-256','acquisition/sha512':'sha-512','examinations/sop':'identifier'}});
 const field=(section,key)=>profile.sections.find(s=>s.key===section).fields.find(f=>f.key===key);
 for(const [section,key] of [['cases','requester'],['evidence','received-from'],['custody','from'],['custody','to']])assert.equal(field(section,key).private,true,section+'/'+key);
 assert.equal(profile.introduced.private['custody/from'],2);
});

test('educational version 2 plans courses and sessions and never publishes learner data',()=>{
 const profile=tracks('educational',{subjects:['course','activities'],primary:'sessions',events:['sessions','work','feedback'],formats:{'course/version':'identifier'}});
 const field=(section,key)=>profile.sections.find(s=>s.key===section).fields.find(f=>f.key===key);
 for(const [section,key] of [['work','field2'],['work','support'],['feedback','feedback']])assert.equal(field(section,key).private,true,section+'/'+key);
 assert.equal(profile.introduced.private['work/field2'],2,'a released learner reference becomes private through the upgrade');
});

test('research and development version 2 records hypotheses, experiments with measured values and the materials and instruments used',()=>{
 const profile=tracks('research-development',{subjects:['questions','materials','equipment'],primary:'experiments',events:['protocols','experiments','findings'],formats:{'protocols/protocol-id':'identifier','experiments/raw-data-sha256':'sha-256','materials/lot':'identifier','equipment/serial':'identifier'}});
 assert.equal(profile.sections.find(s=>s.key==='experiments').fields.find(f=>f.key==='value').uncertainty,'absolute');
 for(const key of ['materials','equipment'])assert.equal(profile.introduced.sections[key],2);
});

test('no lab book type is left as a skeleton of two fields per section',()=>{
 for(const profile of laboratoryProfiles)assert.ok(profile.sections.reduce((sum,s)=>sum+s.fields.length,0)>profile.sections.length*2,profile.id);
});

test('arts and audio software track works, collection items and plug-ins',()=>{
 tracks('arts-creative',{subjects:['works','collections'],primary:'sessions',events:['studies','sessions','presentations','loans','reflection'],formats:{}});
 const audio=tracks('audio-software',{subjects:['plugin'],primary:'host-test',events:['dsp','build','host-test','listening','release'],formats:{'plugin/identifier':'identifier','build/artefact-sha256':'sha-256','host-test/binary-sha256':'sha-256','release/release-sha256':'sha-256'}});
 assert.equal(audio.version,2);assert.equal(audio.introduced.sections.plugin,2);
 assert.ok(laboratoryProfiles.every(profile=>profile.tracking),'every lab book type tracks its subjects');
});
