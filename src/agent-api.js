// The agent API: a stable, documented contract for programs on this computer,
// from any provider. Each operation's JSON Schema validates its input and is
// published in the OpenAPI description, so the description is always what the
// server accepts. Operations translate into the app's own commands, which still
// perform every check; this layer never writes storage itself.
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {AppError} from './errors.js';
import {recordBrowse} from './web/record-query.js';
import {RECORD_TYPES,STATUSES} from './web/record-types.js';
import {RELATION_TYPES} from './web/record-model.js';
import {WORKFLOW_ROLES,workflowRole} from './web/record-workflow.js';
import {markdownRichText,richTextForAgents,agentRichText} from './agent-markdown.js';
import {AGENT_APP_GUIDE} from './agent-app-guide.js';
import {LOCAL_PICTURE_EXTENSIONS,localPicturePath} from './media-import-local.js';
import {agentFigureOutput,agentSurfaceOperations,agentSurfaceReads,saveAgentSurfaces} from './agent-surface-figures.js';
import {VIEW_SCREENS,VIEW_PREFERENCE_SECTIONS,VIEW_SCREEN_FIELDS} from './view-screens.js';

export const AGENT_API_VERSION='1.0.0';
const UUID='^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$';
const id={type:'string',pattern:UUID},nullableId={type:['string','null'],pattern:UUID};
const cursor={type:['string','null'],maxLength:4096,description:'Opaque cursor from the previous page, or null for the first page.'};
const limit=max=>({type:'integer',minimum:1,maximum:max,description:'Items per page, at most '+max+'.'});
const markdown={type:'string',maxLength:60000,description:'Text in a small Markdown: # to ### headings, paragraphs, - and 1. lists, > quotes, ``` code blocks, **bold**, *italic*, `code` (code may sit inside bold, italic or a link, as in **`R1`:**) and [label](address) links: web addresses, and record links (observanda://...) exactly as records/get returns them. A table is a pipe table with a header row and a --- row, under a line "Table: <title>" (the title is required); cells are plain text, with \\| for a pipe and <br> for a line break. A picture of the record is placed on a line of its own with ![alternative text](figure:<mediaId>), mediaId from records/get attachments. Scientific notation: ^...^ is a superscript and ~...~ a subscript, as in 5×10^-3^ F, V~0~ and m^2^ (no spaces inside, or write \\ for a space). Greek letters, units and signs are written as the characters themselves: × · ± ≈ ° µ Ω α ε π. A displayed formula is a line "$$ <label>", the formula in TeX on the lines below (V(t) = V_0 \\exp\\left(-\\frac{t}{R C}\\right)), and a line "$$"; the label is required and describes the formula, and a formula that cannot be typeset is refused. In TeX, Greek letters, × and ° may be typed as characters; write µ as \\mu and words or units as \\text{...}, as in 100\\,\\text{G}\\Omega. Citations and sketches read back as one [book ...] line each; leave that line as read to keep them. Tables, formulas and placements keep their ids when the text is changed. HTML is kept as text.'};
const date={type:['string','null'],pattern:'^\\d{4}-\\d{2}-\\d{2}$',description:'The day the work happened (YYYY-MM-DD), or null when unknown.'};
const sectionInput={type:'object',additionalProperties:false,required:['title'],properties:{id:{...id,description:'Keep an existing section by its id; omit for a new section.'},title:{type:'string',minLength:1,maxLength:160},text:markdown,
 website:{type:'boolean',description:'Whether this section may appear on websites when its record is shared there. false keeps it private: it never reaches a website. Omit to keep the stored choice (a new section may appear). Change it only when the owner asks.'},
 pdf:{type:'boolean',description:'Whether this section may appear in PDFs when its record is shared there. false keeps it private: it never reaches a PDF. Omit to keep the stored choice (a new section stays out of PDFs). Change it only when the owner asks.'}}};
const recordFields={
 type:{type:'string',enum:RECORD_TYPES.map(type=>type.id)},
 title:{type:'string',minLength:1,maxLength:180},
 status:{type:'string',enum:[...STATUSES],description:'The record\'s progress. A draft never appears on websites or in PDFs, whatever its sharing choices; they take effect when it is no longer a draft.'},
 outcome:{type:'string',maxLength:500,description:'How the work turned out, in the record\'s own words, for example passed, failed or partial. An empty string clears it.'},
 tags:{type:'array',maxItems:64,items:{type:'string',minLength:1,maxLength:40}},
 occurredOn:date,text:markdown,
 sections:{type:'array',maxItems:200,items:sectionInput,description:'The full list of sections, in order. Sections left out are removed.'}
};
const book={projectId:id,labBookId:id};
const OVERVIEW_LAB_BOOKS=50,OVERVIEW_COUNT_READS=4;
// records/pictures waits this long for a picture to be prepared, within the connection's idle limit.
const PICTURE_WAIT_SECONDS=30,PICTURE_POLL_MS=250;
// A picture's size, in pixels of the page as the app lays it out (the view operation).
export const AGENT_VIEW_SIZE=Object.freeze({width:Object.freeze({minimum:320,maximum:3840,default:1440}),height:Object.freeze({minimum:240,maximum:4320,default:900}),fullHeight:16384});
const viewSize=(name,what)=>({type:'integer',minimum:AGENT_VIEW_SIZE[name].minimum,maximum:AGENT_VIEW_SIZE[name].maximum,description:what+' Defaults to '+AGENT_VIEW_SIZE[name].default+'.'});
const recordOutput={type:'object',properties:{
 id,revision:{type:'string',description:'Pass this as expectedRevision when you update the record.'},type:{type:'string'},title:{type:'string'},status:{type:'string'},tags:{type:'array',items:{type:'string'}},
 outcome:{type:'string',description:'How the work turned out, in the record\'s own words; empty when not recorded.'},
 occurredOn:{type:['string','object']},text:{type:'string',description:'The record text as plain text.'},
 sections:{type:'array',items:{type:'object',properties:{id,title:{type:'string'},text:{type:'string'},website:{type:'boolean',description:'false: this section is private and never reaches a website.'},pdf:{type:'boolean',description:'false: this section is private and never reaches a PDF.'}}}},
 links:{type:'array',items:{type:'object',properties:{id,type:{type:'string'},role:{type:['string','null']},label:{type:'string'},recordId:id,sameLabBook:{type:'boolean'}}}},
 figures:agentFigureOutput(id),
 attachments:{type:'array',description:'The record\'s images, audio and video, changed by their own operations: records/pictures adds a picture, records/pictures/remove takes one off the record, and research/records/values/save with field media:{mediaId} changes caption, alternative text and sharing.',items:{type:'object',properties:{mediaId:id,kind:{type:'string',enum:['image','audio','video']},caption:{type:'string'},alternativeText:{type:'string'},website:{type:'boolean',description:'Websites may show it when the record is shared.'},pdf:{type:'boolean',description:'PDFs may show it when the record is shared.'}}}},createdAt:{type:'string'},updatedAt:{type:'string'}}};
const written={type:'object',properties:{id,revision:{type:'string'},title:{type:'string'}}};

export const AGENT_OPERATIONS=Object.freeze([
 {name:'me',method:'GET',access:'read',summary:'Describe this key: its name, workspace, scope, access and expiry.',output:{type:'object'}},
 {name:'projects/list',method:'POST',access:'read',summary:'List the projects this key can reach, one page at a time.',
  input:{type:'object',additionalProperties:false,properties:{parentId:{...nullableId,description:'List the projects inside this project; null lists the top level.'},cursor,limit:limit(50)}},
  output:{type:'object',properties:{projects:{type:'array',items:{type:'object',properties:{projectId:id,parentId:nullableId,title:{type:'string'},description:{type:'string'},kind:{type:'string'}}}},nextCursor:cursor}}},
 {name:'workspace/overview',method:'POST',access:'read',summary:'List the projects this key can reach, each with its lab books and their record counts, a page of projects at a time.',
  description:'Each project lists up to '+OVERVIEW_LAB_BOOKS+' lab books; when it has more, labBooksCursor is set: pass it as cursor to lab-books/list for the rest. recordCount is null when a lab book cannot be read now, for example while it is locked with its own password; labBooks is null when the project itself cannot be read now.',
  input:{type:'object',additionalProperties:false,properties:{cursor,limit:limit(20)}},
  output:{type:'object',properties:{projects:{type:'array',items:{type:'object',properties:{projectId:id,parentId:nullableId,title:{type:'string'},kind:{type:['string','null']},
   labBooks:{type:['array','null'],items:{type:'object',properties:{labBookId:id,title:{type:'string'},recordCount:{type:['integer','null']}}}},labBooksCursor:cursor}}},nextCursor:cursor}}},
 {name:'lab-books/list',method:'POST',access:'read',summary:'List the lab books of a project.',
  input:{type:'object',additionalProperties:false,required:['projectId'],properties:{projectId:id,cursor,limit:limit(50)}},
  output:{type:'object',properties:{labBooks:{type:'array',items:{type:'object',properties:{labBookId:id,title:{type:'string'}}}},nextCursor:cursor}}},
 {name:'lab-books/create',method:'POST',access:'write',summary:'Create a lab book in a project. It opens with the same access as the rest of the workspace; no password is involved.',
  input:{type:'object',additionalProperties:false,required:['projectId','title'],properties:{projectId:id,title:{type:'string',minLength:1,maxLength:120,description:'The lab book name; it is also its folder name, so it must be unique in the project.'}}},
  output:{type:'object',properties:{labBookId:id,title:{type:'string'}}}},
 {name:'records/list',method:'POST',access:'read',summary:'List the records of a lab book, optionally matching search text.',
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId'],properties:{...book,search:{type:'string',maxLength:512},cursor,limit:limit(100)}},
  output:{type:'object',properties:{records:{type:'array',items:{type:'object'}},nextCursor:cursor,total:{type:'integer'}}}},
 {name:'records/get',method:'POST',access:'read',summary:'Read one record, with its revision.',
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','recordId'],properties:{...book,recordId:id}},output:recordOutput},
 {name:'records/create',method:'POST',access:'write',summary:'Create a record in a lab book.',
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','record'],properties:{...book,record:{type:'object',additionalProperties:false,required:['type','title'],properties:recordFields}}},
  output:{type:'object',properties:{id,revision:{type:'string'},title:{type:'string'}}}},
 {name:'records/update',method:'POST',access:'write',summary:'Change a record. Only the fields you send change; expectedRevision must be the revision you last read.',
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','recordId','expectedRevision','changes'],properties:{...book,recordId:id,expectedRevision:{type:'string',pattern:'^[a-f0-9]{64}$'},changes:{type:'object',additionalProperties:false,minProperties:1,properties:recordFields}}},
  output:{type:'object',properties:{id,revision:{type:'string'},title:{type:'string'}}}},
 {name:'records/link',method:'POST',access:'write',summary:'Link a record to another record, in the same lab book or another lab book of the same project.',
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','recordId','expectedRevision','link'],properties:{...book,recordId:id,expectedRevision:{type:'string',pattern:'^[a-f0-9]{64}$'},
   link:{type:'object',additionalProperties:false,required:['recordId'],properties:{type:{type:'string',minLength:1,maxLength:80,description:'How the records relate, for example: '+RELATION_TYPES.join(', ')+'. Defaults to Related to, or to the name of its role.'},role:{type:'string',enum:WORKFLOW_ROLES.map(role=>role.id),description:'A workflow role, as in the app: run-of links a run to its investigation (one per run; a new one replaces it), follows-run links a run to the run before it, uses-method and compares point at the current saved revision of the target.'},recordId:{...id,description:'The record to link to.'},labBookId:{...id,description:'Its lab book, when it is not this one. It must be in the same project.'}}}}},
  output:{type:'object',properties:{id,revision:{type:'string'},title:{type:'string'},linkId:id}}},
 {name:'records/unlink',method:'POST',access:'write',summary:'Remove a link from a record.',
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','recordId','expectedRevision','linkId'],properties:{...book,recordId:id,expectedRevision:{type:'string',pattern:'^[a-f0-9]{64}$'},linkId:id}},
  output:written},
 {name:'records/delete',method:'POST',access:'write',summary:'Remove a record from its lab book, as Remove record does in the app: for a record made by mistake, such as a duplicate or a wrong entry.',
  description:'expectedRevision must be the revision you last read; a record changed since is refused with RECORD_CHANGED. The app\'s own removal runs: the record leaves its lab book, its lists and the website content made from it. '+
   'Its saved revisions and original evidence stay in the workspace, and links from other records keep pointing at it and read as removed. Observanda has no command to bring a removed record back, so read it first and remove only a record you mean to.',
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','recordId','expectedRevision'],properties:{...book,recordId:id,expectedRevision:{type:'string',pattern:'^[a-f0-9]{64}$'}}},
  output:{type:'object',properties:{id,title:{type:'string',description:'The removed record\'s title.'}}}},
 {name:'files/attach',method:'POST',access:'write',activity:null,summary:'Bring files from a folder on this computer into a record. Observanda checks and copies them in the background; then call files/apply.',
  description:'The folder must be outside the workspace. Each path is relative to it, with forward slashes. The files are hashed now and checked again before they are copied; a file that changes stops the attachment.',
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','recordId','expectedRevision','source','paths','title'],properties:{...book,recordId:id,expectedRevision:{type:'string',pattern:'^[a-f0-9]{64}$'},
   source:{type:'string',minLength:1,maxLength:4096,description:'Absolute path of the folder holding the files.'},paths:{type:'array',minItems:1,maxItems:1000,items:{type:'string',minLength:1,maxLength:1024}},
   title:{type:'string',minLength:1,maxLength:300,description:'What these files are, as shown on the record.'},purpose:{type:'string',enum:['evidence','preparation','analysis'],description:'Defaults to evidence.'},
   method:{type:'string',maxLength:3000},tool:{type:'string',maxLength:200},toolVersion:{type:'string',maxLength:200},sourceRevision:{type:'string',maxLength:500,description:'For example the commit the files came from.'}}},
  output:{type:'object',properties:{id,title:{type:'string'},proposalId:id,pin:{type:'string'},state:{type:'string'}}}},
 {name:'files/status',method:'POST',access:'read',summary:'See how an attachment is progressing: staging, prepared (ready for files/apply), applying or completed.',
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','recordId','proposalId'],properties:{...book,recordId:id,proposalId:id}},
  output:{type:'object',properties:{id,proposalId:id,pin:{type:'string'},state:{type:'string'},files:{type:'array'},job:{type:['object','null']},completed:{type:'boolean'}}}},
 {name:'files/apply',method:'POST',access:'write',activity:'files/attach',summary:'Add prepared files to the record. Call it once files/status reports prepared.',
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','recordId','proposalId','pin'],properties:{...book,recordId:id,proposalId:id,pin:{type:'string',pattern:'^[a-f0-9]{64}$'}}},
  output:{type:'object',properties:{id,title:{type:'string'},proposalId:id,state:{type:'string'}}}},
 {name:'records/pictures',method:'POST',access:'write',activity:'files/attach',summary:'Add a picture from a folder on this computer to a record\'s images, audio and video, with its caption and alternative text.',
  description:'The folder must be outside the workspace; path is the picture inside it, with forward slashes ('+LOCAL_PICTURE_EXTENSIONS.join(', ')+'). Observanda copies it and prepares it in the background, as for a picture added in the app, '+
   'then adds it to the record. The picture stays private unless website or pdf is true. When preparing takes longer than '+PICTURE_WAIT_SECONDS+' seconds the reply is state preparing, with mediaId: '+
   'call again with mediaId instead of source and path (and the same other fields) until state is completed. Caption and alternative text can be changed later with research/records/values/save, field media:{mediaId}.',
  example:{projectId:'{projectId}',labBookId:'{labBookId}',recordId:'{recordId}',expectedRevision:'{revision}',source:'/home/me/field-photos',path:'2024/hive-3.jpg',caption:'Hive 3 after the spring inspection',alternativeText:'Wooden beehive with an open lid on grass',website:true,pdf:false},
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','recordId','expectedRevision'],properties:{...book,recordId:id,expectedRevision:{type:'string',pattern:'^[a-f0-9]{64}$'},
   source:{type:'string',minLength:1,maxLength:4096,description:'Absolute path of the folder holding the picture. Required unless mediaId is given.'},
   path:{type:'string',minLength:1,maxLength:512,description:'The picture, relative to source, with forward slashes. Required unless mediaId is given.'},
   mediaId:{...id,description:'Continue a picture whose earlier reply was state preparing; then leave out source and path.'},
   caption:{type:'string',maxLength:1500,description:'Shown with the picture. Defaults to empty.'},alternativeText:{type:'string',maxLength:1500,description:'Describes the picture for people who cannot see it. Defaults to empty.'},
   website:{type:'boolean',description:'Let websites show the picture when the record is shared. Defaults to false.'},pdf:{type:'boolean',description:'Let PDFs show the picture when the record is shared. Defaults to false.'}}},
  output:{type:'object',properties:{id,revision:{type:'string'},title:{type:'string'},mediaId:id,state:{type:'string',enum:['preparing','completed']}}}},
 {name:'records/pictures/remove',method:'POST',access:'write',summary:'Take a picture, recording or video off a record, as Remove media does in the app: for one that is wrong or outdated.',
  description:'mediaId is one of the record\'s attachments from records/get; expectedRevision must be the record\'s revision you last read, and a record changed since is refused with RECORD_CHANGED. '+
   'The media leaves the record, so websites and PDFs made from it no longer show it. The original file stays in the workspace, and earlier revisions and other records that use it keep it. '+
   'A picture still placed in the summary or a section (a line ![alternative text](figure:<mediaId>)) is refused with MEDIA_IN_USE: take that line out of the text with records/update first, then remove the picture. '+
   'To replace a picture, add the new one with records/pictures, place it where the old one was, then remove the old one.',
  example:{projectId:'{projectId}',labBookId:'{labBookId}',recordId:'{recordId}',expectedRevision:'{revision}',mediaId:'{mediaId}'},
  input:{type:'object',additionalProperties:false,required:['projectId','labBookId','recordId','expectedRevision','mediaId'],properties:{...book,recordId:id,expectedRevision:{type:'string',pattern:'^[a-f0-9]{64}$'},mediaId:id}},
  output:{type:'object',properties:{id,revision:{type:'string'},title:{type:'string'},mediaId:id}}},
 ...agentSurfaceOperations({id,book}),
 {name:'view',method:'POST',access:'read',media:'image/png',summary:'See a page as Observanda shows it: a record page, an app screen, a website page or a PDF page, as a PNG picture.',
  description:'The desktop app draws the page in a hidden window with the app\'s own rendering and answers with the picture (Content-Type image/png); refusals are JSON, as for every operation. '+
   'A record page is the record\'s reading view in the app window; with a project or lab book key the picture shows only the page itself, without the app\'s navigation. '+
   'A screen is one of the app\'s own screens, such as the dashboard, a lab book\'s list of records, Tools, the website editor or a Preferences section, as the owner sees it; screens need a workspace key, and the capture window only reads, so a screen shows what is saved, never a change. '+
   'clip main narrows a record page or a screen to its main area, without the app\'s navigation, which lists the workspace\'s projects. '+
   'A website page is drawn exactly as the website editor previews it: edition draft is the page as it is now in the editor, published is the page as the published files show it (only pages included in the published site). '+
   'A PDF page is drawn from the PDF the app makes of that saved document revision, as the PDF editor previews its pages. Website and PDF pictures need a workspace key. '+
   'One picture is taken at a time (VIEW_BUSY). Without the desktop app, for example when Observanda runs from the command line, the answer is VIEW_DESKTOP.',
  input:{type:'object',additionalProperties:false,required:['target'],properties:{
   target:{type:'object',additionalProperties:false,required:['kind'],description:'What to see. record: projectId, labBookId and recordId. screen: screen and the ids that screen needs. website-page: websiteId, path and optionally edition. pdf: documentId, revision and optionally page.',properties:{
    kind:{type:'string',enum:['record','screen','website-page','pdf']},
    screen:{type:'string',enum:Object.keys(VIEW_SCREENS),description:'screen: which screen. project needs projectId; lab-book needs projectId and labBookId (its list of records); website-editor needs websiteId; preferences needs section; the others need nothing more. inventory, sample-analysis and calendar show those modules across the workspace, when they are turned on.'},
    section:{type:'string',enum:VIEW_PREFERENCE_SECTIONS,description:'screen preferences: the section to show.'},
    projectId:{...id,description:'record: the record\'s project. screen: the project of a project or lab-book screen.'},labBookId:{...id,description:'record: the record\'s lab book. screen: the lab book of a lab-book screen.'},recordId:{...id,description:'record: the record.'},
    websiteId:{...id,description:'website-page and the website-editor screen: the website, site.id from the website-files/list command.'},
    path:{type:'string',minLength:6,maxLength:512,pattern:'\\.html$',description:'website-page: the page, for example index.html or results.html.'},
    edition:{type:'string',enum:['draft','published'],description:'website-page: draft (the default) or published.'},
    documentId:{...id,description:'pdf: the PDF document, from the pdf/list command.'},
    revision:{type:'string',pattern:'^[a-f0-9]{64}$',description:'pdf: the saved revision of the document to draw, from pdf/list.'},
    page:{type:'integer',minimum:1,maximum:100000,description:'pdf: the page number, from 1 (the default).'}}},
   width:viewSize('width','The window width; for a PDF page, the width of the drawn page.'),
   height:viewSize('height','The window height; not used for a PDF page.'),
   clip:{type:'string',enum:['window','main'],description:'record and screen: window (the default for a workspace key) is the whole app window; main is only the page\'s main area. Other keys always get main.'},
   fullPage:{type:'boolean',description:'Draw the whole length of a record page, a screen or a website page instead of one window height, up to '+AGENT_VIEW_SIZE.fullHeight+' pixels. Defaults to false.'}}},
  output:{type:'string',format:'binary',description:'A PNG picture.'}}
]);
const byName=new Map(AGENT_OPERATIONS.map(operation=>[operation.name,operation]));

// The subset of JSON Schema used above, checked exactly as published.
function check(schema,value,at='input'){
 const fail=()=>{throw new AppError('INVALID',[{field:at}]);};
 const types=[].concat(schema.type??[]);
 if(types.length&&!types.some(type=>type==='null'?value===null:type==='integer'?Number.isSafeInteger(value):type==='array'?Array.isArray(value):type==='object'?value!==null&&typeof value==='object'&&!Array.isArray(value):typeof value===type))fail();
 if(value===null)return;
 if(schema.enum&&!schema.enum.includes(value))fail();
 if(typeof value==='string'){if(value.length<(schema.minLength??0)||value.length>(schema.maxLength??Infinity)||schema.pattern&&!new RegExp(schema.pattern).test(value))fail();}
 if(typeof value==='number'&&(value<(schema.minimum??-Infinity)||value>(schema.maximum??Infinity)))fail();
 if(Array.isArray(value)){if(value.length>(schema.maxItems??Infinity))fail();value.forEach((item,index)=>check(schema.items,item,at+'['+index+']'));}
 if(types.includes('object')&&schema.properties){
  if(schema.additionalProperties===false&&Object.keys(value).some(key=>!Object.hasOwn(schema.properties,key)))fail();
  if((schema.required??[]).some(key=>!Object.hasOwn(value,key))||Object.keys(value).length<(schema.minProperties??0))fail();
  for(const [key,property] of Object.entries(schema.properties))if(Object.hasOwn(value,key))check(property,value[key],at+'.'+key);
 }
}

export function agentRoute(method,pathname){
 if(pathname==='/api/v1/openapi.json')return method==='GET'?{description:true}:null;
 const match=/^\/api\/v1\/agent\/([a-z-]+(?:\/[a-z-]+){0,2})$/.exec(pathname),operation=match&&byName.get(match[1]);
 return operation&&operation.method===method?{operation}:null;
}
const forbidden=()=>{throw new AppError('AGENT_KEY_SCOPE');};
function inScope(key,{projectId=null,labBookId=null}){
 if(key.scope.kind==='workspace')return true;
 if(projectId!==key.scope.projectId)return false;
 return key.scope.kind==='project'||labBookId===null||labBookId===key.scope.labBookId;
}
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
function decode(value){if(value==null)return null;try{return JSON.parse(Buffer.from(value,'base64url').toString('utf8'));}catch{throw new AppError('INVALID',[{field:'input.cursor'}]);}}
const dateValue=value=>value===null?{kind:'unknown'}:value;
const dateOutput=value=>typeof value==='string'?value:value?.kind==='unknown'?null:value;

// Every project the key reaches, with its lab books and record counts. A count is
// the lab book's own revision read (no record is loaded); a book that cannot be
// read now, such as one locked with its own password, has a null count.
async function overview(input,{key,run}){
 const page=decode(input.cursor)??{offset:0},size=input.limit??10;if(!Number.isSafeInteger(page.offset)||page.offset<0)throw new AppError('INVALID',[{field:'input.cursor'}]);
 const projectEntry=project=>({projectId:project.projectId,parentId:project.parentId??null,title:project.summary?.title??'',kind:project.summary?.kind??null});
 let projects,nextCursor=null;
 if(key.scope.kind==='workspace'){
  const value=await run('/api/projects/list',{offset:page.offset,limit:size,revision:null});
  projects=value.projects.map(projectEntry);
  nextCursor=page.offset+value.projects.length<value.total?encode({offset:page.offset+value.projects.length}):null;
 }else{
  // A project or lab book key reaches one project: find it, whatever its place in the list.
  projects=[];
  for(let offset=0;page.offset===0;){
   const value=await run('/api/projects/list',{offset,limit:100,revision:null}),found=value.projects.find(project=>project.projectId===key.scope.projectId);
   if(found){projects=[projectEntry(found)];break;}
   offset+=value.projects.length;if(!value.projects.length||offset>=value.total)break;
  }
 }
 const unreadable=error=>{if(['SERVER_CLOSING','WORKSPACE_CHANGED'].includes(error.code))throw error;return null;};
 const recordCount=async(projectId,item)=>{
  try{const value=await run('/api/projects/'+projectId+'/lab-books/'+item.labBookId+'/workspace/read/version',{workspaceId:item.namespaceId});return Number.isSafeInteger(value?.recordCount)?value.recordCount:null;}
  catch(error){return unreadable(error);}
 };
 // A lab book key reaches one lab book: its project's list is read until it is found.
 const books=async projectId=>{
  if(key.scope.kind!=='lab-book')return run('/api/projects/'+projectId+'/lab-books/list',{after:null,limit:OVERVIEW_LAB_BOOKS,revision:null});
  for(let after=null;;){
   const value=await run('/api/projects/'+projectId+'/lab-books/list',{after,limit:100,revision:null}),found=value.items.filter(item=>item.labBookId===key.scope.labBookId);
   if(found.length||!value.next)return {items:found,next:null};after=value.next;
  }
 };
 for(const project of projects){
  const value=await books(project.projectId).catch(unreadable),labBooks=[];
  if(!value){Object.assign(project,{labBooks:null,labBooksCursor:null});continue;}
  // Each count opens its own lab book: a few are read at once, so a large workspace answers in time.
  const items=value.items.filter(item=>inScope(key,{projectId:project.projectId,labBookId:item.labBookId})),counts=new Array(items.length);
  let next=0;const worker=async()=>{while(next<items.length){const index=next++;counts[index]=await recordCount(project.projectId,items[index]);}};
  await Promise.all(Array.from({length:Math.min(OVERVIEW_COUNT_READS,items.length)},worker));
  items.forEach((item,index)=>labBooks.push({labBookId:item.labBookId,title:item.directory,recordCount:counts[index]}));
  Object.assign(project,{labBooks,labBooksCursor:value.next??null});
 }
 return {projects,nextCursor};
}

// A picture of one page. Each kind of target takes exactly its own fields; the page
// must be one the key reaches, and the server checks that it exists before the
// desktop app draws it.
const VIEW_TARGETS={record:{required:['projectId','labBookId','recordId'],optional:[]},screen:{required:['screen'],optional:VIEW_SCREEN_FIELDS},'website-page':{required:['websiteId','path'],optional:['edition']},pdf:{required:['documentId','revision'],optional:['page']}};
async function viewPage(input,{key,run,view}){
 const target=input.target,fields=VIEW_TARGETS[target.kind];
 for(const name of Object.keys(target))if(name!=='kind'&&!fields.required.includes(name)&&!fields.optional.includes(name))throw new AppError('INVALID',[{field:'input.target.'+name}]);
 for(const name of fields.required)if(!Object.hasOwn(target,name))throw new AppError('INVALID',[{field:'input.target.'+name}]);
 if(input.clip!==undefined&&!['record','screen'].includes(target.kind))throw new AppError('INVALID',[{field:'input.clip'}]);
 const picture={width:input.width??AGENT_VIEW_SIZE.width.default,height:input.height??AGENT_VIEW_SIZE.height.default,fullPage:input.fullPage??false};
 if(target.kind==='screen'){
  // Each screen takes exactly the ids it needs.
  const needs=VIEW_SCREENS[target.screen];
  for(const name of VIEW_SCREEN_FIELDS)if(Object.hasOwn(target,name)!==needs.includes(name))throw new AppError('INVALID',[{field:'input.target.'+name}]);
  if(key.scope.kind!=='workspace')forbidden();
  if(target.screen==='lab-book')await run('/api/projects/'+target.projectId+'/lab-books/'+target.labBookId+'/workspace/read/start',{});
  else if(target.screen==='project')await run('/api/projects/'+target.projectId+'/lab-books/list',{after:null,limit:1,revision:null});
  const ids=Object.fromEntries(needs.map(name=>[name,target[name]]));
  return view({...picture,kind:'screen',screen:target.screen,...ids,clip:input.clip??'window'});
 }
 if(target.kind==='record'){
  if(!inScope(key,{projectId:target.projectId,labBookId:target.labBookId}))forbidden();
  const prefix='/api/projects/'+target.projectId+'/lab-books/'+target.labBookId,start=await run(prefix+'/workspace/read/start',{});
  const selected=await run(prefix+'/workspace/read/selection',{workspaceId:start.metadata.id,ids:[target.recordId]});
  if(!selected.book?.entries?.some(entry=>entry.id===target.recordId))throw new AppError('NOT_FOUND');
  // The app's navigation lists the workspace's projects: only a workspace key sees it.
  return view({...picture,kind:'record',projectId:target.projectId,labBookId:target.labBookId,recordId:target.recordId,clip:key.scope.kind==='workspace'?input.clip??'window':'main'});
 }
 // Websites and the workspace's PDFs belong to the workspace, as their commands do.
 if(key.scope.kind!=='workspace')forbidden();
 if(target.kind==='website-page')return view({...picture,kind:'website-page',websiteId:target.websiteId,path:target.path,edition:target.edition??'draft'});
 return view({...picture,kind:'pdf',documentId:target.documentId,revision:target.revision,page:target.page??1});
}

// A picture from a folder on this computer, added to a record as the app adds one:
// the same media import and media.prepare job, the record's media attach command,
// then the media details (caption, alternative text, website and PDF consent)
// through the field the app's details form saves. A picture that takes longer to
// prepare answers state preparing; the agent continues it with its mediaId.
async function addPicture(input,{run,read,prefix,workspaceId,now,pause}){
 const resume=Object.hasOwn(input,'mediaId');
 for(const name of ['source','path'])if(Object.hasOwn(input,name)===resume)throw new AppError('INVALID',[{field:'input.'+name}]);
 if(!resume&&!localPicturePath(input.path))throw new AppError('INVALID',[{field:'input.path'}]);
 const {record,revision}=await read(input.recordId);if(revision!==input.expectedRevision)throw new AppError('RECORD_CHANGED');
 const media=(action,data)=>run(prefix+'/media-imports/'+action,data);
 const imported=resume?{id:input.mediaId,...await media('job',{id:input.mediaId})}:await media('import-local',{source:input.source,path:input.path}),mediaId=imported.id;
 let job=imported.job;
 for(const until=now().getTime()+PICTURE_WAIT_SECONDS*1000;['queued','running'].includes(job.state)&&now().getTime()<until;){await pause(PICTURE_POLL_MS);job=(await media('job',{id:mediaId})).job;}
 if(['queued','running'].includes(job.state))return {id:record.id,revision,title:record.title,mediaId,state:'preparing'};
 if(job.state!=='completed')throw new AppError(job.error??'MEDIA_INVALID');
 if(job.result?.kind!=='image')throw new AppError('MEDIA_INVALID');
 await run(prefix+'/research/records/media',{workspaceId,recordId:record.id,action:'attach',mediaId});
 const field='media:'+mediaId,base=await run(prefix+'/research/records/values/read',{workspaceId,recordId:record.id,field});
 const details={...base.value.value,caption:input.caption??'',alt:input.alternativeText??'',share:input.website===true,sharePdf:input.pdf===true};
 await run(prefix+'/research/records/values/save',{workspaceId,recordId:record.id,field,expectedRevision:base.revision,value:{value:details}});
 const saved=await read(record.id);return {id:record.id,revision:saved.revision,title:saved.record.title,mediaId,state:'completed'};
}

// run(route,data) executes one of the app's own commands through the owner's
// session; the server enforces the key's read or write access on each command.
// view(request) asks the desktop app for the picture (server.js); it answers with PNG bytes.
export async function runAgentOperation(operation,input,{key,run,view,now=()=>new Date(),pause=delay}){
 if(operation.access==='write'&&key.access!=='write')forbidden();
 if(operation.input)check(operation.input,input??{});else if(input!==undefined&&input!==null)throw new AppError('INVALID');
 if(operation.name==='me')return {name:key.name,workspaceId:key.workspaceId,scope:key.scope,access:key.access,expiresAt:key.expiresAt,apiVersion:AGENT_API_VERSION};
 if(operation.name==='view')return viewPage(input,{key,run,view});
 if(!inScope(key,{projectId:input.projectId??(operation.name==='projects/list'?key.scope.projectId??null:null),labBookId:input.labBookId??null})&&!['projects/list','workspace/overview'].includes(operation.name))forbidden();
 if(operation.name==='projects/list'){
  const page=decode(input.cursor)??{offset:0},size=input.limit??50;if(!Number.isSafeInteger(page.offset)||page.offset<0)throw new AppError('INVALID',[{field:'input.cursor'}]);
  const value=await run('/api/projects/list',{parentId:input.parentId??null,offset:page.offset,limit:size,revision:null});
  const projects=value.projects.filter(project=>inScope(key,{projectId:project.projectId})).map(project=>({projectId:project.projectId,parentId:project.parentId,title:project.summary.title,description:project.summary.description,kind:project.summary.kind}));
  return {projects,nextCursor:page.offset+value.projects.length<value.total?encode({offset:page.offset+value.projects.length}):null};
 }
 if(operation.name==='workspace/overview')return overview(input,{key,run});
 if(operation.name==='lab-books/list'){
  const value=await run('/api/projects/'+input.projectId+'/lab-books/list',{after:input.cursor??null,limit:input.limit??50,revision:null});
  return {labBooks:value.items.filter(item=>inScope(key,{projectId:input.projectId,labBookId:item.labBookId})).map(item=>({labBookId:item.labBookId,title:item.directory})),nextCursor:value.next??null};
 }
 if(operation.name==='lab-books/create'){
  // A key for one lab book cannot add lab books to its project.
  if(key.scope.kind==='lab-book')forbidden();
  const labBookId=randomUUID(),result=await run('/api/projects/'+input.projectId+'/lab-books/create',{id:randomUUID(),book:{id:labBookId,title:input.title,projectId:input.projectId},username:'',password:''});
  return {labBookId:result?.book?.labBookId??labBookId,title:input.title};
 }
 const prefix='/api/projects/'+input.projectId+'/lab-books/'+input.labBookId;
 const start=await run(prefix+'/workspace/read/start',{}),workspaceId=start.metadata.id;
 const read=async recordId=>{
  const value=await run(prefix+'/workspace/read/selection',{workspaceId,ids:[recordId]}),record=value.book?.entries?.find(entry=>entry.id===recordId);
  if(!record)throw new AppError('NOT_FOUND');return {record,revision:value.recordRevisions[recordId]};
 };
 const surfaces=agentSurfaceReads({run,prefix,workspaceId});
 if(operation.name==='records/surfaces/get')return surfaces.surface((await read(input.recordId)).record,input.figureId,input.surfaceId);
 if(operation.name==='records/surfaces'){
  const {record,revision}=await read(input.recordId);if(revision!==input.expectedRevision)throw new AppError('RECORD_CHANGED');
  return saveAgentSurfaces(input,{run,prefix,workspaceId,record,read});
 }
 if(operation.name==='records/list'){
  const value=await run(prefix+'/research/records/query',{workspaceId,query:{projectId:null,notebookId:null,filter:'all',search:input.search??'',browse:recordBrowse()},cursor:input.cursor??null,limit:input.limit??25});
  return {records:value.records.map(item=>({id:item.id,type:item.type,title:item.title,status:item.status,updatedAt:item.updatedAt})),nextCursor:value.nextCursor??null,total:value.total};
 }
 if(operation.name==='records/get'){
  const {record,revision}=await read(input.recordId);
  return {id:record.id,revision,type:record.type,title:record.title,status:record.status,outcome:record.outcome??'',tags:record.tags,occurredOn:dateOutput(record.occurredOn),text:richTextForAgents(record.body),
   sections:record.sections.map(section=>({id:section.id,title:section.title,text:richTextForAgents(section.body),website:section.share!==false,pdf:section.sharePdf===true})),
   links:record.relations.filter(link=>link.target.kind==='record').map(link=>({id:link.id,type:link.type,role:link.role??null,label:link.label,recordId:link.target.id,sameLabBook:link.target.workspaceId===workspaceId})),
   figures:await surfaces.figures(record),attachments:record.attachments.map(item=>({mediaId:item.id,kind:item.kind,caption:item.caption,alternativeText:item.alt,website:item.share===true,pdf:item.sharePdf===true})),createdAt:record.createdAt,updatedAt:record.updatedAt};
 }
 const sections=(values,existing=[])=>values.map(section=>{
  if(section.id&&!existing.some(item=>item.id===section.id))throw new AppError('INVALID',[{field:'sections'}]);
  // A section sent back as it was read keeps its stored text, figures and tables included, and
  // everything else stored with it. Whether it may reach websites and PDFs changes only when sent.
  const stored=section.id?existing.find(item=>item.id===section.id):undefined;
  const choices={...(typeof section.website==='boolean'?{share:section.website}:{}),...(typeof section.pdf==='boolean'?{sharePdf:section.pdf}:{})};
  return {...stored,id:section.id??randomUUID(),title:section.title,body:agentRichText(section.text??'',stored?.body,figures),...choices};
 });
 // A placement shows one of the record's own figures or pictures.
 let figures=new Set();
 const apply=(record,fields)=>{
  figures=new Set([...(record.figures??[]).map(figure=>figure.id),...(record.attachments??[]).filter(item=>item.kind==='image').map(item=>item.id)]);
  const next={...record};
  for(const key of ['type','title','status','outcome','tags'])if(Object.hasOwn(fields,key))next[key]=fields[key];
  if(Object.hasOwn(fields,'occurredOn'))next.occurredOn=dateValue(fields.occurredOn);
  if(Object.hasOwn(fields,'text'))next.body=agentRichText(fields.text,record.body,figures);
  if(Object.hasOwn(fields,'sections'))next.sections=sections(fields.sections,record.sections);
  return next;
 };
 const save=async(recordId,expectedRevision,record)=>{
  // A receipt, not the saved workspace: the record is read back on its own below,
  // and a workspace of any size can be written.
  await run(prefix+'/research/records/save',{workspaceId,changes:[{id:recordId,expectedRevision,record}],receipt:true});
  const saved=await read(recordId);return {id:recordId,revision:saved.revision,title:saved.record.title};
 };
 const at=now().toISOString();
 if(operation.name==='records/create'){
  const recordId=randomUUID();
  const record=apply({id:recordId,notebookId:input.labBookId,type:'note',title:'',body:markdownRichText(''),contributors:[],relations:[],tags:[],occurredOn:{kind:'unknown'},createdAt:at,updatedAt:at,share:false,figures:[],status:'draft',sections:[],attachments:[]},input.record);
  return save(recordId,null,record);
 }
 const intake=(action,data)=>run(prefix+'/v1/intake/'+action,{version:1,...data});
 const progress=value=>({id:value.recordId,proposalId:value.id,pin:value.pin,state:value.state,files:value.files.map(({path,size,sha256})=>({path,size,sha256})),job:value.job??null,completed:!!value.receipt});
 if(operation.name==='files/attach'){
  const proposalId=randomUUID();
  const built=await intake('builder-review',{id:proposalId,workspaceId,recordId:input.recordId,expectedRevision:input.expectedRevision,source:input.source,paths:input.paths,purpose:input.purpose??'evidence',title:input.title,
   method:input.method??'',tool:input.tool??'',toolVersion:input.toolVersion??'',sourceRevision:input.sourceRevision??'',profile:null,adapter:null});
  const staged=await intake('stage',{source:input.source,workspaceId,recordId:input.recordId,id:proposalId,expectedPin:built.preview.pin,authoredManifest:built.manifest,proof:built.proof});
  return {id:input.recordId,title:built.targetTitle,proposalId,pin:built.preview.pin,state:staged.state};
 }
 if(operation.name==='files/status')return progress(await intake('status',{workspaceId,recordId:input.recordId,id:input.proposalId}));
 if(operation.name==='files/apply'){
  const applied=await intake('apply',{workspaceId,recordId:input.recordId,id:input.proposalId,expectedPin:input.pin});
  return {id:input.recordId,title:(await read(input.recordId)).record.title,proposalId:input.proposalId,state:applied.state};
 }
 if(operation.name==='records/pictures')return addPicture(input,{run,read,prefix,workspaceId,now,pause});
 if(operation.name==='records/pictures/remove'){
  // The app's Remove media command: it checks the media value's own revision and refuses a placed picture.
  const {record,revision}=await read(input.recordId);if(revision!==input.expectedRevision)throw new AppError('RECORD_CHANGED');
  if(!record.attachments.some(item=>item.id===input.mediaId))throw new AppError('NOT_FOUND');
  const base=await run(prefix+'/research/records/values/read',{workspaceId,recordId:record.id,field:'media:'+input.mediaId});
  await run(prefix+'/research/records/media',{workspaceId,recordId:record.id,action:'remove',mediaId:input.mediaId,expectedRevision:base.revision});
  const saved=await read(record.id);return {id:record.id,revision:saved.revision,title:saved.record.title,mediaId:input.mediaId};
 }
 if(operation.name==='records/link'){
  const {record,revision}=await read(input.recordId);if(revision!==input.expectedRevision)throw new AppError('RECORD_CHANGED');
  // The target's lab book must be one this key reaches, in the same project.
  const targetBook=input.link.labBookId??input.labBookId;if(!inScope(key,{projectId:input.projectId,labBookId:targetBook}))forbidden();
  const targetPrefix='/api/projects/'+input.projectId+'/lab-books/'+targetBook,targetWorkspace=targetBook===input.labBookId?workspaceId:(await run(targetPrefix+'/workspace/read/start',{})).metadata.id;
  const selected=await run(targetPrefix+'/workspace/read/selection',{workspaceId:targetWorkspace,ids:[input.link.recordId]}),target=selected.book?.entries?.find(entry=>entry.id===input.link.recordId);
  if(!target)throw new AppError('NOT_FOUND');
  // Workflow roles follow the app's rules: a run belongs to one investigation,
  // and exact roles point at the current saved revision of the target.
  const role=input.link.role?workflowRole(input.link.role):null;
  if(role&&(target.id===record.id||(role.id==='run-of'||role.id==='follows-run')&&record.type!=='run'||role.id==='run-of'&&target.type==='run'))throw new AppError('INVALID',[{field:'input.link.role'}]);
  const reference={workspaceId:targetWorkspace,kind:'record',id:target.id,...(role?.exact?{revision:selected.recordRevisions[target.id]}:{})};
  const linkId=randomUUID(),kept=role?.id==='run-of'?record.relations.filter(link=>link.role!=='run-of'):record.relations;
  const relations=[...kept,{id:linkId,type:input.link.type??(role?role.label:'Related to'),...(role?{role:role.id}:{}),target:reference,label:target.title}];
  return {...await save(record.id,revision,{...record,relations,updatedAt:at}),linkId};
 }
 if(operation.name==='records/unlink'){
  const {record,revision}=await read(input.recordId);if(revision!==input.expectedRevision)throw new AppError('RECORD_CHANGED');
  if(!record.relations.some(link=>link.id===input.linkId))throw new AppError('NOT_FOUND');
  return save(record.id,revision,{...record,relations:record.relations.filter(link=>link.id!==input.linkId),updatedAt:at});
 }
 if(operation.name==='records/delete'){
  // The app's Remove record command checks the revision again as it removes.
  const {record,revision}=await read(input.recordId);if(revision!==input.expectedRevision)throw new AppError('RECORD_CHANGED');
  const removed=await run(prefix+'/research/records/remove',{workspaceId,recordId:record.id,expectedRevision:revision});
  if(!removed?.recordScope?.missing?.includes(record.id))throw new AppError('RECORD_CHANGED');
  return {id:record.id,title:record.title};
 }
 if(operation.name==='records/update'){
  const {record,revision}=await read(input.recordId);
  if(revision!==input.expectedRevision)throw new AppError('RECORD_CHANGED');
  return save(record.id,revision,{...apply(record,input.changes),updatedAt:at});
 }
 throw new AppError('NOT_FOUND');
}

// OpenAPI 3.1, served by the installed app, so an agent learns this build's API.
export function agentOpenApi(origin){
 const error={description:'Refused. The body has a stable code, a message and details.',content:{'application/json':{schema:{type:'object',properties:{code:{type:'string'},message:{type:'string'},details:{type:'array'}}}}}};
 const passing={...error,description:'Refused for a passing condition (WORKLOAD_BUSY, DATABASE_BUSY, DATABASE_UNAVAILABLE, STORAGE_INTERRUPTED: the drive or network share holding the workspace stopped answering). Nothing was refused for good: retry after the seconds in the Retry-After header, then read the result before repeating a write, since a write may already be saved.',headers:{'Retry-After':{schema:{type:'integer'},description:'Seconds to wait before retrying.'}}};
 const paths={};
 for(const operation of AGENT_OPERATIONS){
  paths['/api/v1/agent/'+operation.name]={[operation.method.toLowerCase()]:{
   operationId:operation.name.replace(/[-/](.)/g,(_,c)=>c.toUpperCase()),summary:operation.summary,
   description:(operation.description?operation.description+' ':'')+(operation.access==='write'?'Needs a key with read and write access.':'Any key may call this within its scope.'),
   security:[{agentKey:[]}],
   ...(operation.input?{requestBody:{required:true,content:{'application/json':{schema:operation.input,...(operation.example?{example:operation.example}:{})}}}}:{}),
   responses:{200:{description:'Done.',content:{[operation.media??'application/json']:{schema:operation.output}}},422:error,401:error,403:error,404:error,409:error,423:error,503:passing}
  }};
 }
 const command={name:'command',in:'path',required:true,schema:{type:'string'},description:'The app command, without /api/: for example projects/<projectId>/lab-books/<labBookId>/research/records/values/save, website-files/save or pdf/list.'};
 // The guide sits with the method its commands use, and whole at the top of the description,
 // so no method shows an empty guide.
 const guide=method=>AGENT_APP_GUIDE.filter(step=>step.method===method.toUpperCase());
 const appCommand=method=>({operationId:'appCommand'+method,summary:'Run one of the app\'s own commands, as the owner\'s screens do.',
  description:'Lab book data: every record is read and written through its lab book, with projects/<projectId>/lab-books/<labBookId>/... commands (workspace/read/..., research/...); the workspace/overview, projects/list and lab-books/list operations give the project and lab book ids. A project or lab book key reaches only its own project or lab book. For workspace keys, workspace/read/start and workspace/read/version read the workspace\'s own metadata, which holds no records. Websites: website-files/..., website-record-updates/check|apply and website-analysis/check (workspace keys). PDFs: pdf/... (workspace keys). Reading: GET dashboard. '+
   'The body, the reply and every check are those of the app itself; a read key may run only commands that read. Passwords, keys, devices, preferences and workspace storage are not reachable. Changes are listed under the key\'s name in Preferences, Agents. '+(guide(method).length?'x-observanda-guide lists the main commands with example bodies.':'The main commands, with example bodies, are listed under x-observanda-guide at the top of this description and with the POST method.'),
  security:[{agentKey:[]}],parameters:[command],...(method==='Post'?{requestBody:{required:false,content:{'application/json':{schema:{type:'object'}},'application/octet-stream':{schema:{type:'string',format:'binary'}}}}}:{}),
  responses:{200:{description:'The app\'s own reply.'},422:error,401:error,403:error,404:error,409:error,423:error,503:passing},
  ...(guide(method).length?{'x-observanda-guide':guide(method)}:{})});
 paths['/api/v1/agent/app/{command}']={get:appCommand('Get'),post:appCommand('Post')};
 return {openapi:'3.1.0',
  info:{title:'Observanda agent API',version:AGENT_API_VERSION,description:'Use Observanda from programs on this computer. The workspace owner creates a key in Observanda (Preferences, Agents); send it as a bearer token. A key works only while its workspace, and the project or lab book it reaches, is unlocked in the app. Every change goes through the same checks as a change made in the app. x-observanda-guide lists the main app commands with example bodies. To see how a record, website page or PDF page looks, call the view operation: it answers with a PNG picture drawn by the app itself.','x-observanda-guide':AGENT_APP_GUIDE},
  servers:[{url:origin}],
  components:{securitySchemes:{agentKey:{type:'http',scheme:'bearer',description:'An Observanda agent key (obsk_...).'}}},
  paths};
}
