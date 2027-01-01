// A search matches an item's values, never the names of its fields.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {searchMatches,searchValues} from '../src/web/modules/search-match.js';
import {moduleSearch} from '../src/modules/view.js';

const stored=data=>moduleSearch({data});
const breadboard=stored({name:'Breadboard',code:'BB-830',kind:'equipment',unit:'pcs',links:[],location:'Drawer 2',values:{rows:63},capacity:1,description:'',fieldSchema:[{key:'pitch',label:'Pitch'}]});

test('field names never match a search',()=>{
 for(const needle of ['ink','links','kind','unit','location','capacity','values','description','fieldschema','key','label'])assert.equal(searchMatches(breadboard,needle),false,needle);
});
test('every value matches, nested ones included, whatever their case',()=>{
 for(const needle of ['breadboard','bread','bb-830','equipment','pcs','drawer 2','63','pitch'])assert.equal(searchMatches(breadboard,needle),true,needle);
 assert.equal(searchMatches(stored({name:'Screen printing INK'}),'ink'),true);assert.equal(searchMatches(breadboard,''),true);
 assert.deepEqual(searchValues({a:'X',b:[1,{c:true}],d:null}),['x','1','true']);
});
test('a search text that is not JSON is matched as it is',()=>{
 assert.equal(searchMatches('plain words','words'),true);assert.equal(searchMatches('plain words','ink'),false);
});
