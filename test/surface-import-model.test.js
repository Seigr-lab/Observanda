import test from 'node:test';
import assert from 'node:assert/strict';
import {SurfaceImportError,surfaceTable,surfaceTableShape,surfaceTableHasHeadings,surfaceTableColumns,readSurfaceTable,importedSurface,looksLikeSurfaceJSON,readSurfaceJSON,withNewIdentity} from '../src/web/surface-import-model.js';
import {SURFACE_LIMITS,createSurfaceFigure,surfaceFigureIssues} from '../src/web/surface-figure-model.js';
import {surfaceFixture} from './surface-figure-fixture.js';
// Tables become surfaces exactly as given, or are refused with the place that is wrong.
const problems=(source,options)=>{try{readSurfaceTable(surfaceTable(source),options);}catch(error){assert.ok(error instanceof SurfaceImportError,error.stack);return error.problems;}assert.fail('The table was accepted');};

test('a long table gives a surface with its names, units, colours and holes',()=>{
 const table=surfaceTable('x (m),y (h),height (°C),colour\n2,0,5,1\n1,0,4,\n1,3,,7\n');
 assert.equal(surfaceTableShape(table),'long');assert.equal(surfaceTableHasHeadings(table),true);assert.deepEqual(surfaceTableColumns(table),{x:0,y:1,height:2,color:3});
 const {surface,report}=readSurfaceTable(table,{shape:'long'});
 assert.deepEqual([surface.x,surface.y],[{label:'x',unit:'m',values:[1,2]},{label:'y',unit:'h',values:[0,3]}]);assert.deepEqual(surface.heights,[[4,5],[null,null]]);assert.deepEqual(surface.colors,[[null,1],[7,null]]);
 assert.deepEqual(report,{columns:2,rows:2,holes:2,colorHoles:2,sortedX:true,sortedY:false,inexact:0});
 const figure=createSurfaceFigure({title:'Warmth',surfaces:[importedSurface(surface,{name:'Morning'})]});assert.deepEqual(surfaceFigureIssues(figure),[]);assert.equal(figure.surfaces[0].z.unit,'°C');
});

test('a matrix is recognised, sorted by its axes and keeps every height at its own place',()=>{
 const table=surfaceTable('\t3\t1\t2\n5\t13\t11\t\n4\t23\t21\t22');assert.equal(surfaceTableShape(table),'matrix');
 const {surface,report}=readSurfaceTable(table,{shape:'matrix'});assert.deepEqual(surface.x.values,[1,2,3]);assert.deepEqual(surface.y.values,[4,5]);assert.deepEqual(surface.heights,[[21,22,23],[11,null,13]]);
 assert.equal(surface.colors,null);assert.equal(report.holes,1);assert.equal(report.sortedX&&report.sortedY,true);
});

test('decimal commas are read only when chosen, and digits that cannot be kept are counted',()=>{
 const source='x;y;height\n0,5;1;2,25\n1,5;2;0,12345678901234567891\n',{surface,report}=readSurfaceTable(surfaceTable(source),{shape:'long',decimal:','});
 assert.deepEqual(surface.x.values,[.5,1.5]);assert.equal(surface.heights[0][0],2.25);assert.equal(report.inexact,1);
 assert.equal(problems(source,{shape:'long'})[0].key,'importNumber');
});

test('what cannot be used is refused with its line and column',()=>{
 assert.deepEqual(problems('x,y,z\n0,0,1\n0,0,2\n1,a,3\n,1,4\n',{shape:'long'}),[{key:'importDuplicate',values:{x:0,y:0,line:3,before:2}},{key:'importNumber',values:{line:4,column:2,value:'a'}},{key:'importPlaceMissing',values:{line:5,axis:'x'}}]);
 assert.equal(problems('x,y,z\n-0,0,1\n0,0,2\n',{shape:'long'})[0].key,'importDuplicate');
 assert.deepEqual(problems(',1,1\n2,3,4\n3,5,6\n',{shape:'matrix'}),[{key:'importRepeated',values:{axis:'x',value:1,line:1,column:3}}]);
 assert.equal(problems(',1,\n2,3,4\n3,5,6\n',{shape:'matrix'})[0].key,'importHeadingMissing');
 assert.equal(problems('x,y,z\n1,1,\n2,2,\n',{shape:'long'})[0].key,'importNoHeights');
 assert.equal(problems('x,y,z\n1,1,3\n',{shape:'long'})[0].key,'importAxisSize');
 assert.equal(problems('x,y,z\n1,1,3\n',{shape:'long',columns:{x:0,y:0,height:2,color:null}})[0].key,'importColumns');
});

test('a table over the size of one surface is refused before it is kept',()=>{
 const wide=SURFACE_LIMITS.axisMaximum+1,long='x,y,z\n'+Array.from({length:wide},(_,i)=>i+',0,1').join('\n');
 assert.deepEqual(problems(long,{shape:'long'}),[{key:'importAxisLimit',values:{axis:'x',line:wide+1,max:SURFACE_LIMITS.axisMaximum}}]);
 const matrix=','+Array.from({length:wide},(_,i)=>i).join(',')+'\n1'+',2'.repeat(wide)+'\n2'+',2'.repeat(wide);assert.equal(problems(matrix,{shape:'matrix'})[0].key,'importAxisSize');
});

test('the JSON of a 3D figure brings its surfaces back with nothing lost',()=>{
 const figure=surfaceFixture(),source=JSON.stringify(figure);assert.equal(looksLikeSurfaceJSON(source),true);assert.equal(looksLikeSurfaceJSON('x,y,z'),false);
 const read=readSurfaceJSON(source);assert.deepEqual(read.surfaces,figure.surfaces);const fresh=withNewIdentity(read.surfaces[0]);assert.notEqual(fresh.id,figure.surfaces[0].id);assert.deepEqual({...fresh,id:figure.surfaces[0].id},figure.surfaces[0]);
 for(const wrong of ['{','{"title":"A plot","series":[]}'])assert.throws(()=>readSurfaceJSON(wrong),error=>error.problems[0].key==='importJSON');
 const damaged=structuredClone(figure);damaged.surfaces[0].name='';assert.throws(()=>readSurfaceJSON(JSON.stringify(damaged)),error=>error.problems[0].issue.key==='nameRequired');
});
