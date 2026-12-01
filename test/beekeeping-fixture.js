import {randomUUID} from 'node:crypto';
import {labBookContent,labBookDraft,sampleRecords} from './lab-book-fixture.js';
import {upgradeNotebook} from '../src/model.js';
import {starterTemplate} from '../src/web/project-templates.js';
import {templateFrom} from '../src/web/notebook-schema.js';
import {documentRecord} from '../src/web/record-activity.js';
// An apiary lab book's content: built in memory unless the stored content of a lab book made with
// `beekeepingLabBook` is given, which then receives the records.
export function beekeepingFixture({book}={}){
 const given=!!book;book??=upgradeNotebook(labBookContent('Apiary'));const notebook=book.notebooks[0];
 if(!given){notebook.title='Apiary';notebook.configuration=starterTemplate('beekeeping').configuration;}
 const source=sampleRecords(notebook.id)[0];
 const record=(key,title,occurredOn='2026-09-20')=>({...structuredClone(source),id:randomUUID(),notebookId:notebook.id,type:'note',title,body:'',contributors:[],relations:[],tags:[],occurredOn,status:'completed',sections:[],figures:[],attachments:[],share:false,template:templateFrom(notebook.configuration.sections.find(s=>s.key===key))});
 const hive=record('hive','Hive 01'),other=record('hive','Hive 02'),colony=record('colony','Colony A'),inspection=record('inspection','Autumn inspection');
 hive.template.values['hive-id']='01';other.template.values['hive-id']='02';colony.template.values['colony-id']='A';
 inspection.template.values={queen:'Not seen',eggs:'Observed',extent:'Partial internal',health:'PRIVATE HEALTH NOTES'};
 documentRecord(book.id,inspection,hive);documentRecord(book.id,inspection,colony);
 book.entries=[hive,other,colony,inspection];return {book,notebook,hive,other,colony,inspection,record};
}
// A new workspace with an apiary lab book configured as the beekeeping starter; see `labBookDraft`.
export const beekeepingLabBook=directory=>labBookDraft(directory,{bookTitle:'Apiary',configuration:starterTemplate('beekeeping').configuration});
