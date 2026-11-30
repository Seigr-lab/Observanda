import {AppError} from './errors.js';
import {createHash} from 'node:crypto';
import {ResearchMaterials} from './research-materials.js';
import {materialReferenceKey} from './web/material-reference.js';
import {hasApproximateComputation} from './web/measurement-computation.js';
import {validSampleSource, validSampleSources} from './web/sample-result-references.js';
import {sampleInterval} from './web/sample-result-numerics.js';
import {sampleScalarLimit} from './web/sample-result-format.js';
import {workspaceReferenceNamespaceMatches} from './research-reference-namespace.js';

const invalid = () => { throw new AppError('LAB_INVALID'); };

const gone = ['NOT_FOUND','PROJECT_DELETED','PROJECT_MOVED','LAB_BOOK_DELETED'];
// A source's reference names the store that holds it. A source in another store
// (a lab book) is read there through the request's reference access, which opens
// that store with the person's own grant; nothing is copied into this owner.
function sampleSourceReader(workspace, {signal, referenceAccess} = {}) {
  let access = null;
  return {
    async resolve(role, source) {
      if (!validSampleSource(role,source)) invalid();
      signal?.throwIfAborted();
      // Without reference access only this owner's own sources can be read.
      if (!referenceAccess || await workspaceReferenceNamespaceMatches(workspace,source.ref)) return readSampleSource(workspace,role,source,{signal});
      access ??= await referenceAccess((await workspace.outline()).metadata.id,{signal});
      try { return await access.useStore(source.ref.workspaceId,storage=>readSampleSource(storage,role,source,{signal})); }
      catch (error) { if (gone.includes(error.code)) throw new AppError('MATERIAL_MISSING'); throw error; }
    },
    close: async () => { await access?.close(); }
  };
}

export async function resolveSampleSource(workspace, role, source, options = {}) {
  const reader = sampleSourceReader(workspace,options);
  try { return await reader.resolve(role,source); } finally { await reader.close(); }
}

async function readSampleSource(workspace, role, source, {signal} = {}) {
  const {ref,cell} = source, materials = new ResearchMaterials(workspace);
  if (role !== 'reading') {
    const {items:[item]}=await materials.describeReferences({items:[ref]});
    if(item.unavailable)throw new AppError('MATERIAL_MISSING');
    return {title:item.title};
  }
  let title, value, approximate, policy;
  if (cell) {
    const reading = await materials.measurements.cell({ref, selector:{kind:'cell',...cell}});
    if (reading.row.excluded) invalid();
    title = reading.doc.title;
    value = {...reading.value,spelling:reading.cellReference??reading.value.spelling};
    policy=reading.column.resourcePolicy;
    approximate = hasApproximateComputation(reading.column);
  } else {
    const doc = await materials.read(ref);
    title = doc.title;
    const measurement = doc.content.measurement;
    value = measurement?.value;
    policy=measurement?.resourcePolicy;
    approximate = hasApproximateComputation(measurement);
  }
  if (value?.presence !== 'value') invalid();
  let spelling=value.spelling;
  if(typeof spelling!=='string'){
    if(!policy||spelling?.format!=='dataset-cell')throw new AppError('DATASET_CELL_SCALAR_REQUIRED');
    if(spelling.characters>Math.min(sampleScalarLimit,policy.resources.maxScalarCharacters))throw new AppError('DATASET_CALCULATION_RESOURCE');
    const {text,total,next}=await materials.readDatasetCell(spelling,{limit:sampleScalarLimit,signal});
    if(next!==null||total!==spelling.characters||createHash('sha256').update(Buffer.from(text,'utf16le')).digest('hex')!==spelling.sha256)throw new AppError('MATERIAL_MISSING');
    spelling=text;
  }
  const scalar = {spelling,representation:value.representation,radix:value.radix,precision:approximate?'approximate':'exact'};
  if (sampleInterval({kind:'numeric',numericVersion:2,value:scalar,lower:null,upper:null}).issue ||
      typeof value.unit !== 'string' || value.unit.length > 80) invalid();
  return {title, value:scalar, unit:value.unit};
}

export async function verifySampleResultSources(workspace, result, options) {
  if (!result || result.provenance === undefined) return;
  if (!validSampleSources(result.provenance)) invalid();
  const {reading,...references}=result.provenance,checked=new Set(),reader=sampleSourceReader(workspace,options);
  try{
  if(reading){
    const resolved=await reader.resolve('reading',reading);
    if(result.kind!=='numeric' || result.unit!==resolved.unit ||
       Object.keys(resolved.value).some(key=>resolved.value[key]!==result.value?.[key]))invalid();
    checked.add(materialReferenceKey(reading.ref));
  }
  for (const [role,source] of Object.entries(references)) {
    const key=materialReferenceKey(source.ref);
    if(!checked.has(key))await reader.resolve(role,source);
    checked.add(key);
  }
  }finally{await reader.close();}
}
