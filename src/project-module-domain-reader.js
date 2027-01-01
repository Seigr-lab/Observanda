// Borrow the held project read transaction for explicitly selected domains.
import {ProjectModuleIdentities} from './project-module-identities.js';
import {readProjectDomainRegistry,checkProjectDomainOwner,domainFormatSQL} from './project-domain-registry.js';
import {moduleHeadCountsSQL} from './modules/catalogue.js';
import {catalogueCountPage} from './postgres-indexes.js';
import {databaseSchemaSession} from './database-schema-session.js';
import {projectDomainSchema} from './project-domain-schema.js';
import {ProjectDomainCatalogue} from './project-domain-catalogue.js';
import {AppError} from './errors.js';
const memberSlots=['module-member:','module-member-index:'];
// Opening a store checks its owner and its head: about ten small reads each.
// In a read-only snapshot, read those answers for every store about to be
// opened in one statement; each store then runs its own checks on them.
async function readStoreChecks(db,session,schemas){
 const values=['modules','owner'],pages=memberSlots.map(prefix=>catalogueCountPage('state',prefix));
 const parts=schemas.map((schema,i)=>{
  const q=table=>'"'+schema+'".'+table,counted=pages.map((page,j)=>catalogueCountPage('state',memberSlots[j],{source:q('state'),first:3+j*2}).query);
  return 'SELECT '+i+' AS n,(SELECT json_agg(version) FROM '+q('domain_format')+') AS formats,'+
   "(SELECT payload FROM "+q('state')+" WHERE slot='objects') AS objects,(SELECT payload FROM "+q('state')+' WHERE slot=$1) AS modules,(SELECT payload FROM '+q('objects')+' WHERE id=$2) AS owner,'+
   '(SELECT count(*) FROM '+q('module_entities')+')::text AS entities,(SELECT count(*)::text FROM '+q('module_events')+') AS events,(SELECT COALESCE(max(ordinal),0)::text FROM '+q('module_events')+') AS last,'+
   counted.map((query,j)=>'(SELECT count FROM ('+query+') AS c) AS count'+j+',(SELECT last FROM ('+query+') AS c) AS last'+j).join(',');
 });
 if(pages.some(page=>page.values.length!==2))throw new AppError('INVALID');
 const rows=await db.all(parts.join(' UNION ALL '),...values,...pages.flatMap(page=>page.values));
 if(rows.length!==schemas.length)throw new AppError('CATALOGUE_DAMAGED');
 for(const row of rows){
  const schema=schemas[row.n],payload=value=>value===null?undefined:{payload:value};
  if(schema===undefined)throw new AppError('CATALOGUE_DAMAGED');
  session.answer(schema,'all',[domainFormatSQL],(row.formats??[]).map(version=>({version})));
  session.answer(schema,'get',["SELECT payload FROM state WHERE slot='objects'"],payload(row.objects));
  session.answer(schema,'get',['SELECT payload FROM state WHERE slot=$1','modules'],payload(row.modules));
  session.answer(schema,'get',['SELECT payload FROM objects WHERE id=$1','owner'],payload(row.owner));
  session.answer(schema,'get',[moduleHeadCountsSQL],{entities:row.entities,events:row.events,last:row.last});
  pages.forEach((page,j)=>session.answer(schema,'get',[page.query,...page.values],{count:row['count'+j],last:row['last'+j]}));
 }
}
export async function projectModuleDomainReader(research){
 // Every supported workspace, project and lab book keeps its modules in domain
 // stores named by this registry. Without it the catalogue holds an earlier layout.
 const registry=await readProjectDomainRegistry(research);if(registry?.commandVersion!==1)throw new AppError('ACCESS_UPGRADE');
 return {registry,async run(operation){
  const mode=await research.db.get("SELECT current_setting('transaction_read_only') AS read_only,current_setting('transaction_isolation') AS isolation"),readOnly=mode.read_only==='on'&&['repeatable read','serializable'].includes(mode.isolation);
  const session=databaseSchemaSession(research.db),stores=new Map(),prepared=new Set(),root=research.workspace.catalogueStore(session.schema(research.db.schema));
  const inspect=async domain=>{
   if(!registry.domains.includes(domain))throw new AppError('INVALID');
   if(!stores.has(domain)){const store=new ProjectDomainCatalogue(research.workspace,session.schema(projectDomainSchema(research.db.id,domain)),domain,registry.namespaceId,{catalogueDb:root.db,readOnly});stores.set(domain,store);await checkProjectDomainOwner(store);}return stores.get(domain);
  };
  // Stores a read will open, prepared together; a writer keeps reading each answer live.
  inspect.prepare=async domains=>{
   const pending=[...new Set(domains)].filter(domain=>registry.domains.includes(domain)&&!stores.has(domain)&&!prepared.has(domain));
   if(!readOnly||!pending.length)return;for(const domain of pending)prepared.add(domain);
   await readStoreChecks(root.db,session,pending.map(domain=>projectDomainSchema(research.db.id,domain)));
  };
  try{return await operation({research:root,registry,inspect,identities:new ProjectModuleIdentities(root,registry,inspect)});}
  finally{session.close();for(const store of stores.values())store.close();await research.db.run('SET LOCAL search_path TO "'+research.db.schema+'", pg_catalog').catch(error=>{if(error.code!=='25P02')throw error;});}
 }};
}
