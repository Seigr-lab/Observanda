import {test} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import {sourceRoot} from '../src/intake/builder.js';

// A source folder is checked against the workspace before anything is read.
test('a source folder is refused when it is the workspace, holds it, or names this computer in a form the check cannot compare',{skip:process.platform!=='win32'},()=>{
 const materials={workspace:{root:'E:\\Lab\\Workspace'}};
 assert.equal(sourceRoot(materials,'E:\\Field notes\\2026'),path.resolve('E:\\Field notes\\2026'));
 // Ordinary network shares stay available for originals kept on another computer.
 assert.equal(sourceRoot(materials,'\\\\storage\\research\\run 4'),path.resolve('\\\\storage\\research\\run 4'));
 for(const source of ['E:\\Lab\\Workspace','E:\\Lab\\Workspace\\.observanda','E:\\Lab','E:\\','relative\\folder',
  '\\\\?\\E:\\Lab\\Workspace','\\\\.\\E:\\Lab\\Workspace','\\\\?\\UNC\\localhost\\E$\\Lab\\Workspace',
  '\\\\localhost\\E$\\Lab\\Workspace','\\\\127.0.0.1\\share\\Workspace','\\\\[::1]\\share','\\\\storage\\E$\\Lab',
  '\\\\'+os.hostname()+'\\share\\Workspace'])
  assert.throws(()=>sourceRoot(materials,source),{code:'INTAKE_INVALID'},source);
});
