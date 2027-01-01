import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareLanguage,activateLanguage,t} from '../src/web/i18n/index.js';
import {labBookProfileLabel,projectKindLabel,projectToolLabel} from '../src/web/project-type-presentation.js';
import {configurationProfileLabels} from '../src/web/configuration-profile-labels.js';
import {projectSettings} from '../src/web/project-settings.js';
import {projectNotebooksUI} from '../src/web/project-notebooks.js';
import {starterTemplate,projectTypeChoice} from '../src/web/project-templates.js';
import {emptyConfiguration} from '../src/web/notebook-schema.js';
import {prepareProfileText} from '../src/web/laboratory/profile-text.js';

const locales=['en','ca','es','nb','nn'];
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const load=locale=>prepareLanguage(locale,{fetcher:async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))})});
const field=(label,control)=>'<label>'+esc(label)+control+'</label>';
const option=(value,label,selected)=>'<option value="'+esc(value)+'"'+(value===selected?' selected':'')+'>'+esc(label)+'</option>';
const settings={enabledModules:['laboratory-beekeeping']};
const projectId='00000000-0000-4000-8000-000000000001',bookId='00000000-0000-4000-8000-000000000002';

function fixture(context){
 const previousDocument=globalThis.document,previousFormData=globalThis.FormData,previousNode=globalThis.Node;
 context.after(()=>{globalThis.document=previousDocument;globalThis.FormData=previousFormData;globalThis.Node=previousNode;activateLanguage('en');});
 // Editors tell page elements from commands sent without one; these stand-in controls are never elements.
 globalThis.Node=class{};
 const project={id:projectId,title:'Project <authored> & 105₆',description:'Original',kind:'Beekeeping',tools:[],parentId:null};
 const book={id:bookId,projectId,title:'Book <authored> & 105₆',configuration:emptyConfiguration()};
 const state={book:{id:'00000000-0000-4000-8000-000000000003',title:'Workspace',projects:[project],notebooks:[book],entries:[]},storage:{contextId:'context'},dashboardSettings:settings};
 const elements={title:{value:project.title},description:{value:project.description},parentId:{value:''},customKind:{value:''},projectId:{value:projectId},publication:{checked:true},pdfPublication:{checked:false}};
 const form={id:'structure-project-form',elements,querySelector:selector=>selector==='.project-config-scroll'?{scrollTop:0}:null,removeAttribute(){},reportValidity:()=>true};
 const dialog={querySelector:()=>({focus(){},scrollTop:0}),close(){}};
 globalThis.document={querySelector:selector=>selector==='#dialog'?dialog:form,activeElement:null};
 globalThis.FormData=class{constructor(){}getAll(){return [];}};
 let html='',saved;
 const services={state,esc,field,option,showDialog:value=>{html=value;},render(){},notify(){},rootBook:()=>state.book,
  projectDirectory:{entries:()=>[],navigation:()=>state.book,refresh:async()=>{}},accessProject:operation=>operation(),
  // A lab book's record types are read through its configuration; these views only need its settings.
  api:async(path,body)=>{if(path==='/api/projects/choices')return new Promise(()=>{});if(path.startsWith('/api/research/configurations/'))throw Object.assign(new Error('Configuration unavailable'),{code:'NOT_FOUND'});saved=body;return {book:state.book,etag:'next'};}
 };
 return {services,project,book,form,elements,html:()=>html,saved:()=>saved};
}

test('project and profile display labels translate without changing stored kinds or starter templates',async context=>{
 context.after(()=>activateLanguage('en'));
 // The application prepares the lab book profile texts at startup (app.js), before any template is read.
 await prepareProfileText();
 const template=starterTemplate('beekeeping'),before=structuredClone(template),originalKind=template.name;
 for(const locale of locales){
  await load(locale);activateLanguage(locale);
  assert.equal(labBookProfileLabel('beekeeping'),t('labBookTypes','beekeeping.label'));
  assert.equal(labBookProfileLabel('clinical-medical'),t('labBookTypes','clinical-medical.label'));
  assert.equal(projectKindLabel('Biosafety & containment'),t('labBookTypes','biosafety-containment.label'));
  assert.equal(projectKindLabel(originalKind),t('labBookTypes','beekeeping.label'));
  assert.equal(projectKindLabel('Project'),t('projectEditors','project'));
  assert.equal(projectKindLabel('Authored <kind>'),'Authored <kind>');
  assert.equal(labBookProfileLabel('custom','Authored <profile>'),'Authored <profile>');
  assert.equal(projectToolLabel('resources'),t('projectEditors','inventoryTool'));
  assert.equal(projectTypeChoice(originalKind,settings),'profile:beekeeping');
  assert.deepEqual(template,before);
 }
});

test('project settings translate controls and persist the canonical selected project kind',async context=>{
 // Project settings are saved in the project's own store, so the project is the open owner.
 const f=fixture(context);f.services.state.projectOwner={projectId};
 for(const locale of locales){
  await load(locale);activateLanguage(locale);
  const ui=projectSettings(f.services);await ui.open(projectId);
  assert.ok(f.html().includes(esc(t('projectEditors','saveProject'))));
  assert.ok(f.html().includes(esc(t('labBookTypes','beekeeping.label'))));
  assert.ok(f.html().includes('value="'+esc(f.project.title)+'"'));
  assert.ok(!f.html().includes('<authored>'));
  await ui.submit(f.form);
  assert.equal(f.saved().project.kind,'Beekeeping');
  assert.equal(f.saved().project.title,f.project.title);
 }
});

test('lab-book cards use localized plurals and profile display without mutating authored data',async context=>{
 const f=fixture(context),configuration=f.book.configuration;
 configuration.profiles.push({id:'beekeeping',enabled:true},{id:'custom-profile',enabled:true});
 const before=structuredClone(f.services.state.book),labels=configurationProfileLabels(f.services),ui=projectNotebooksUI(f.services);
 for(const locale of locales){
  await load(locale);activateLanguage(locale);
  assert.deepEqual(labels.types(f.book),[t('labBookTypes','beekeeping.label'),'custom-profile']);
  for(const count of [0,1,2]){
   const html=ui.card({id:bookId,title:f.book.title,count,route:{action:'open-notebook',id:bookId},types:labels.types(f.book)});
   assert.ok(html.includes(esc(t('projectEditors','records',{count}))));
   assert.ok(html.includes(esc(t('projectEditors','openBook'))));
   assert.ok(html.includes(esc(f.book.title)));assert.ok(!html.includes('<authored>'));
  }
  assert.deepEqual(f.services.state.book,before);
 }
});

test('lab-book deletion review translates the count and escapes names before any destructive action',async context=>{
 // A lab book is deleted from its own store, so it is the open owner.
 const f=fixture(context);f.elements.title.value=f.book.title;
 f.services.state.book.entries=[{id:'record',notebookId:bookId}];f.services.state.projectOwner={projectId,labBookId:bookId};
 const before=structuredClone(f.services.state.book),ui=projectNotebooksUI(f.services);
 for(const locale of locales){
  await load(locale);activateLanguage(locale);
  await ui.action({dataset:{action:'edit-notebook',id:bookId}});
  assert.ok(f.html().includes(esc(t('projectEditors','saveBook'))));
  await ui.action({dataset:{action:'lab-book-delete'}});
  assert.ok(f.html().includes(esc(t('projectEditors','containsRecords',{count:1}))));
  assert.ok(f.html().includes(esc(t('projectEditors','deleteRecords'))));
  assert.ok(f.html().includes(esc(f.book.title)));assert.ok(!f.html().includes('<authored>'));
  assert.deepEqual(f.services.state.book,before);assert.equal(f.saved(),undefined);
 }
});

test('copying workspace details to a new project describes only what the New project dialog offers',async context=>{
 // Workspace preferences > Copy workspace details to a project shows newProjectHelp, then opens this dialog
 // with the workspace name and introduction. A new project's folder is always made in the workspace folder and
 // named after the project (src/project-creation.js), so the dialog has no location field and the help must not ask for one.
 // A new project's dialog also asks for the project's own sign-in (project-settings.js).
 const f=fixture(context);Object.assign(f.elements,{projectUsername:{value:''},projectPassword:{value:''}});
 for(const locale of locales){
  await load(locale);activateLanguage(locale);
  const ui=projectSettings(f.services);await ui.open(null,null,false,{title:'Workspace <authored>',description:'Workspace introduction'});
  assert.ok(f.html().includes(esc(t('projectEditors','newProject'))));
  assert.ok(f.html().includes('name="title" value="'+esc('Workspace <authored>')+'"'));
  assert.ok(f.html().includes('>Workspace introduction</textarea>'));
  assert.ok(!/name="(path|parent|parentId|location)"|storage-browse/.test(f.html()));
  await ui.close();
 }
 activateLanguage('en');assert.ok(!/location/i.test(t('workspaceViews','newProjectHelp')));
});
