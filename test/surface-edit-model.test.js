import test from 'node:test';
import assert from 'node:assert/strict';
import * as edit from '../src/web/surface-edit-model.js';
import {createSurface,createSurfaceFigure,surfaceFigureIssues} from '../src/web/surface-figure-model.js';
import {surfaceFixture} from './surface-figure-fixture.js';
// The editor's own rules: what an edit changes, what is still wrong, and the steps that keep a draft.
const settle=(held,figure)=>{const steps=[];for(let step;(step=edit.nextSurfaceStep(held,figure));){steps.push(step.operation.type);held=step.held;assert.ok(steps.length<100,'the steps come to an end');}return {held,steps};};

test('typed numbers, axis text and readings are read exactly or refused with their place',()=>{
 assert.deepEqual(edit.typedNumbers('1  2.5\n-3e2'),{values:[1,2.5,-300]});assert.ok('error' in edit.typedNumbers('1,5 2'));assert.equal(edit.typedNumber('abc'),null);
 assert.deepEqual(edit.evenNumbers(0,1,5),[0,.25,.5,.75,1]);
 assert.deepEqual(edit.typedTicks('1 = January\n2 = February'),{ticks:[{at:1,text:'January'},{at:2,text:'February'}]});assert.equal(edit.typedTicks('1 = a\nno').error,2);
 const {points}=edit.typedPoints('1; 2; 3\n4; 5; 6; repeated');assert.deepEqual(points,[{x:1,y:2,z:3,text:''},{x:4,y:5,z:6,text:'repeated'}]);assert.deepEqual(edit.typedPoints(edit.pointsText(points)),{points});assert.equal(edit.typedPoints('1; 2').error,1);
});

test('axis values rename places or keep the values that remain',()=>{
 const surface={...createSurface({name:'A'})};Object.assign(surface.x,{values:[1,2,3],measured:[0,2]});Object.assign(surface.y,{values:[1,2]});surface.heights=[[1,2,3],[4,5,6]];
 assert.deepEqual(edit.setAxisValues(surface,'x',[10,20,30]).heights,surface.heights);
 const changed=edit.setAxisValues(surface,'x',[1,3,4,5]);assert.deepEqual(changed.heights,[[1,3,null,null],[4,6,null,null]]);assert.deepEqual(changed.x.measured,[0,1]);
 assert.deepEqual(surface.heights,[[1,2,3],[4,5,6]],'the earlier surface is untouched');
});

test('every problem has its surface and its field, and incomplete values may be kept as a draft',()=>{
 const empty=createSurface({name:''}),figure=createSurfaceFigure({title:'',surfaces:[empty]}),found=edit.surfaceProblemList(figure);
 assert.deepEqual(new Set(found.map(item=>item.field)),new Set(['title','name','heights']));assert.ok(surfaceFigureIssues(figure).length>0);for(const [surface,field] of [[null,'title'],[empty.id,'name'],[empty.id,'heights']])assert.ok(found.some(item=>item.surface===surface&&item.field===field),field);
 assert.deepEqual(edit.surfaceProblemList(figure,{draft:true}),[]);assert.equal(edit.drawableFigure(figure),null);
 const fixed=surfaceFixture();assert.deepEqual(edit.surfaceProblemList(fixed),[]);assert.deepEqual(edit.drawableFigure(fixed),fixed);
});

test('draft steps reach exactly the figure on screen and carry one surface at a time',()=>{
 const held=createSurfaceFigure({surfaces:[createSurface({name:'Empty'})]}),given={...surfaceFixture(),id:held.id};let figure=held;
 for(const surface of given.surfaces)figure=edit.addSurface(figure,surface);figure=edit.removeSurface(figure,held.surfaces[0].id);figure={...figure,title:given.title,description:given.description,view:given.view};
 const first=settle(held,figure);assert.deepEqual(first.held,figure);assert.ok(first.steps.includes('surface-cells')&&first.steps.includes('surface-points'));
 const wide={...surfaceFixture({columns:40,rows:30}),id:held.id},many=settle(held,wide);assert.deepEqual(many.held,wide);assert.ok(many.steps.includes('surface-colors'),'many colours travel as one grid');
 const [sheet]=figure.surfaces,one=edit.editSurface(figure,sheet.id,surface=>edit.setSurfaceCell(surface,'heights',0,0,42));assert.deepEqual(settle(first.held,one),{held:one,steps:['surface-cells']});
 let moved=edit.duplicateSurface(one,sheet.id,{name:'Again'});moved=edit.moveSurface(moved,moved.surfaces[2].id,0);assert.deepEqual(settle(one,moved).held,moved);
 assert.deepEqual(settle(moved,given).held,given);assert.equal(edit.nextSurfaceStep(given,given),null);
});

test('a surface that cannot be kept yet does not hold up the others',()=>{
 const held=surfaceFixture(),[first,second]=held.surfaces;let figure=edit.editSurface(held,first.id,surface=>({...surface,z:{...surface.z,min:9,max:1}}));figure=edit.editSurface(figure,second.id,surface=>({...surface,name:'Renamed'}));
 const kept=edit.keepableFigure(held,figure);assert.deepEqual(kept.figure.surfaces[0],first);assert.equal(kept.figure.surfaces[1].name,'Renamed');assert.equal(kept.problems[0].issue.key,'heightRange');
});

test('undo returns whole edits, and turning the view is not one',()=>{
 const history=edit.surfaceHistory(surfaceFixture()),start=history.figure;
 history.commit(edit.editFigure(history.figure,{title:'A'}),'title');history.commit(edit.editFigure(history.figure,{title:'AB'}),'title');
 const turned={...history.figure.view,opacity:.5};history.look({...history.figure,view:turned});assert.equal(history.undo(),true);assert.equal(history.figure.title,start.title);assert.equal(history.canUndo,false);
 assert.equal(history.redo(),true);assert.equal(history.figure.title,'AB');assert.deepEqual(history.figure.view,turned);
});

test('a reader arranging drawn surfaces keeps the choice of one that cannot be drawn',()=>{
 const figure=surfaceFixture(),[first,second]=figure.surfaces,view={...figure.view,arrangement:'overlay',shown:[first.id,second.id],selected:first.id};
 const partly=edit.editSurface({...figure,view},second.id,surface=>({...surface,heights:surface.heights.map(row=>row.map(()=>null))})),drawn=edit.drawableFigure(partly);assert.deepEqual(drawn.view.shown,[first.id]);
 const next=edit.adoptView(partly,{...drawn.view,opacity:.4},drawn);assert.deepEqual(next.view.shown,[first.id,second.id]);assert.equal(next.view.opacity,.4);
});
