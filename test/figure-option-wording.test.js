import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const json=(locale,namespace)=>readFile(new URL('../src/web/locales/'+locale+'/'+namespace+'.json',import.meta.url),'utf8').then(JSON.parse);

test('both figure editors name the count-sized marker options with the same words',async()=>{
 for(const locale of ['ca','en','es','nb','nn']){
  const markers=await json(locale,'figureMarkerArea'),retained=await json(locale,'retainedFigureEditor');
  assert.equal(retained['markerArea.enabled'],markers.enable,locale);
  assert.equal(retained['markerArea.label'],markers.label,locale);
  assert.equal(retained['markerArea.unitArea'],markers.unitArea,locale);
 }
});
