import {test} from 'node:test';
import assert from 'node:assert/strict';
import {remainingAdvisories as decide,acceptedAdvisories} from '../scripts/dependency-advisories.js';

// The shape of npm audit's report: a package with its own advisory, and the packages that use it.
const plist={name:'plist',title:'plist has uncontrolled recursion in its binary property-list parser',url:'https://github.com/advisories/GHSA-rwwr-mcmf-whxp',severity:'high',range:'<5.0.1'};
const report=(extra={})=>({vulnerabilities:{
 plist:{name:'plist',severity:'high',via:[plist]},
 'app-builder-lib':{name:'app-builder-lib',severity:'high',via:['plist','dmg-builder']},
 'dmg-builder':{name:'dmg-builder',severity:'high',via:['app-builder-lib']},
 ...extra}});
// An accepted advisory of the kind the list holds: one advisory, one build-tool package, exact versions.
const accepted=[{advisory:'GHSA-rwwr-mcmf-whxp',package:'plist',versions:['3.1.0'],reason:'Example: only the packaging tools use this version.'}];
const remainingAdvisories=(report,lock)=>decide(report,lock,accepted);
const lock=(changes={})=>({packages:{'':{},'node_modules/plist':{version:'3.1.0',dev:true},'node_modules/app-builder-lib':{version:'27.0.0-alpha.14',dev:true},'node_modules/dmg-builder':{version:'27.0.0-alpha.14',dev:true},'node_modules/parse5':{version:'8.0.0'},...changes}});

test('an accepted advisory in the packaging tools lets packaging continue',()=>{
 assert.deepEqual(remainingAdvisories(report(),lock()),[]);
});

test('with no advisory accepted, the same report stops packaging',()=>{
 assert.deepEqual(acceptedAdvisories,[]);
 assert.deepEqual(decide(report(),lock()),['plist: GHSA-rwwr-mcmf-whxp']);
});

test('any other advisory, version or use still stops packaging',()=>{
 // An advisory in a package the application ships.
 assert.deepEqual(remainingAdvisories(report({parse5:{name:'parse5',via:[{name:'parse5',url:'https://github.com/advisories/GHSA-wp8c-jm64-5g84'}]}}),lock()),['parse5: used by the application']);
 // The same advisory once plist is part of the application.
 assert.deepEqual(remainingAdvisories(report(),lock({'node_modules/plist':{version:'3.1.0'}})),['plist: used by the application']);
 // Another plist version, also nested deeper.
 assert.deepEqual(remainingAdvisories(report(),lock({'node_modules/x/node_modules/plist':{version:'3.0.6',dev:true}})),['plist: GHSA-rwwr-mcmf-whxp']);
 // A second advisory in plist, or one in a packaging tool itself.
 const other={name:'plist',url:'https://github.com/advisories/GHSA-aaaa-bbbb-cccc'};
 assert.deepEqual(remainingAdvisories({vulnerabilities:{plist:{via:[plist,other]}}},lock()),['plist: GHSA-aaaa-bbbb-cccc']);
 assert.deepEqual(remainingAdvisories(report({'dmg-builder':{via:[{name:'dmg-builder',url:'https://github.com/advisories/GHSA-rwwr-mcmf-whxp'}]}}),lock()),['dmg-builder: GHSA-rwwr-mcmf-whxp']);
 // A package reported through one that the report does not explain.
 assert.deepEqual(remainingAdvisories(report({'app-builder-lib':{via:['tar']}}),lock({'node_modules/tar':{version:'8.0.5',dev:true}})),['app-builder-lib: through tar']);
});
