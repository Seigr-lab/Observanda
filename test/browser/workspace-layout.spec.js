import {navigate,preferences,editWorkspace} from './preferences-helper.js';
import {test,expect} from '@playwright/test';
import {mkdtemp,readFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {startServer} from '../../src/server.js';
import {labBookWorkspace} from '../lab-book-fixture.js';
import {RecordWriting} from '../../src/record-writing.js';
let app,root,preferencesFile,f;
// The writing editor stores a rich-text document; one typed line is one paragraph.
const paragraph=text=>({type:'doc',content:[{type:'paragraph',attrs:{align:'inherit'},content:[{type:'text',text}]}]});
// Preferences belong to the computer and stay outside the workspace folder,
// whose name is the displayed workspace name. The workspace uses the current
// database storage: outdated file storage refuses editing and website pages.
// Each test first creates a lab book workspace and starts a server, which alone takes most of the
// default 30 seconds on a busy computer.
test.beforeEach(()=>test.setTimeout(60000));
test.beforeEach(async({page})=>{const directory=await mkdtemp(path.join(os.tmpdir(),'observanda-layout-'));f=await labBookWorkspace(directory,{workspaceTitle:'Materials studio',projectTitle:'Long-running environmental research',bookTitle:'Research records and extended field recordings'});root=f.root;preferencesFile=path.join(directory,'preferences.json');app=await startServer({root,preferencesFile,deviceStore:f.deviceStore,port:0});await page.goto(app.url);});test.afterEach(async()=>{await app.close();await f.close();});
test('workspace identity, legible tree and a persistent draggable and keyboard-resizable sidebar',async({page})=>{
 await expect(page.locator('.topbar')).toContainText(path.basename(root));await expect(page.locator('.topbar [data-action=save]')).toHaveCount(0);await expect(page.locator('.workspace-switch')).toHaveCount(0);await expect(page.locator('.sidebar .tree-kind,.sidebar .notebook-link small')).toHaveCount(0);
 const handle=page.getByRole('separator',{name:'Resize navigation'}),box=await handle.boundingBox();await page.mouse.move(box.x+4,box.y+150);await page.mouse.down();await page.mouse.move(box.x+140,box.y+150,{steps:8});await page.mouse.up();await expect(handle).toHaveAttribute('aria-valuenow','408');
 await expect.poll(async()=>JSON.parse(await readFile(preferencesFile,'utf8').catch(()=>'{"interface":{}}')).interface.navigationWidth).toBe(408);await page.reload();await expect(page.locator('.sidebar')).toHaveCSS('width','408px');await handle.focus();await page.keyboard.press('ArrowRight');await expect(handle).toHaveAttribute('aria-valuenow','424');await expect.poll(async()=>JSON.parse(await readFile(preferencesFile,'utf8').catch(()=>'{"interface":{}}')).interface.navigationWidth).toBe(424);
 // In the narrowest window the navigation stays beside the page and can still be resized.
 await page.setViewportSize({width:800,height:600});await expect(handle).toBeVisible();await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('record footer saves and discards only the current section and policy forms have their own save',async({page})=>{
 // A saved record is edited one area at a time: its writing editor saves or discards only that text.
 await navigate(page,'All records');await page.locator('.records-table').getByRole('link',{name:'Watching a seed unfold',exact:true}).click();await page.getByRole('button',{name:'Edit record',exact:true}).click();
 const summary=page.locator('.record-editing [data-record-edit-area=summary]'),writing=page.getByRole('dialog',{name:'Edit summary / context',exact:true}),stored=async()=>(await new RecordWriting(f.book.storage).read({workspaceId:f.book.workspaceId,recordId:f.records[0].id,sectionId:null})).value.body;
 await summary.getByRole('button',{name:'Edit summary / context',exact:true}).click();await expect(writing.getByRole('button',{name:'Save changes',exact:true})).toBeDisabled();await writing.locator('.ProseMirror').fill('Only this record');await writing.getByRole('button',{name:'Save changes',exact:true}).click();await expect(writing).not.toBeVisible();await expect(summary).toContainText('Only this record');expect(await stored()).toEqual(paragraph('Only this record'));
 await summary.getByRole('button',{name:'Edit summary / context',exact:true}).click();await writing.locator('.ProseMirror').fill('Unwanted');await writing.getByRole('button',{name:'Discard this edit',exact:true}).click();await writing.getByRole('button',{name:'Discard this edit and its checkpoint?',exact:true}).click();await expect(writing).not.toBeVisible();await expect(summary).toContainText('Only this record');await expect(summary).not.toContainText('Unwanted');expect(await stored()).toEqual(paragraph('Only this record'));
 await preferences(page,'Storage & access');await page.getByLabel('Maximum original file (MiB)',{exact:true}).fill('256');await page.getByRole('button',{name:'Save media limits'}).click();await expect(page.locator('#notice')).toContainText('Media limits saved.');await page.reload();await expect(page.getByLabel('Maximum original file (MiB)',{exact:true})).toHaveValue('256');
 await page.getByLabel('Maximum original file (MiB)',{exact:true}).fill('42');await navigate(page,'Projects');await page.getByRole('dialog',{name:'Unsaved changes'}).getByRole('button',{name:'Discard changes'}).click();await preferences(page,'Storage & access');await expect(page.getByLabel('Maximum original file (MiB)',{exact:true})).toHaveValue('256');
});

test('right-side dragging saves only width while appearance edits still require an explicit save',async({page})=>{
 await preferences(page,'App appearance');await page.locator('[data-disclosure=app-layout] summary').click();await page.getByRole('button',{name:'App layout',exact:true}).click();await page.getByLabel('Menu position',{exact:true}).selectOption('right');await page.getByRole('dialog').getByRole('button',{name:'Save app settings',exact:true}).click();await page.getByRole('button',{name:'Done',exact:true}).click();
 // Done waits for the save already sent, then closes the dialog; the page behind it is editable only after that.
 await expect(page.locator('#dialog')).not.toBeVisible();
 const original=(await f.workspace.read()).book.appearance.accent;await page.locator('[data-interface=fontSize]').fill('20');
 // The menu stays as the author left it; open it only when it is closed.
 const handle=page.getByRole('separator',{name:'Resize navigation'});if(!await handle.isVisible())await page.getByRole('button',{name:'Menu',exact:true}).click();const box=await handle.boundingBox();await page.mouse.move(box.x+4,200);await page.mouse.down();await page.mouse.move(box.x-60,200,{steps:6});await page.mouse.up();await expect(handle).toHaveAttribute('aria-valuenow','336');await expect.poll(async()=>JSON.parse(await readFile(preferencesFile,'utf8').catch(()=>'{"interface":{}}')).interface.navigationWidth).toBe(336);expect(JSON.parse(await readFile(preferencesFile,'utf8')).interface.fontSize).toBe(17);
 await navigate(page,'Projects');await page.getByRole('dialog',{name:'Unsaved changes'}).getByRole('button',{name:'Discard changes'}).click();await expect(page.locator('#main-navigation')).toBeVisible();await expect(handle).toHaveAttribute('aria-valuenow','336');
});

// One type scale (docs/ui-overhaul/2026-11-25-consistency-design.md, rule 2): every h2 on a page has one
// size and every h3 another, smaller one, whichever part of the page holds the heading.
test('project, lab book and record pages each use one size per heading level',async({page})=>{
 const scale=()=>page.evaluate(()=>{const sizes=tag=>[...new Set([...document.querySelectorAll('#main .page-frame '+tag)].filter(h=>h.checkVisibility()).map(h=>parseFloat(getComputedStyle(h).fontSize)))];return {h1:sizes('h1'),h2:sizes('h2'),h3:sizes('h3')};});
 const check=async()=>{const {h1,h2,h3}=await scale();expect(h1).toHaveLength(1);expect(h2.length).toBeLessThanOrEqual(1);expect(h3.length).toBeLessThanOrEqual(1);if(h2.length)expect(h2[0]).toBeLessThan(h1[0]);if(h2.length&&h3.length)expect(h3[0]).toBeLessThan(h2[0]);};
 await navigate(page,'All records');await page.locator('.records-table').getByRole('link',{name:'Watching a seed unfold',exact:true}).click();await expect(page.locator('#main h1')).toHaveText('Watching a seed unfold');await check();
 const trail=page.getByRole('navigation',{name:'Location'});await trail.getByRole('button',{name:'Research records and extended field recordings',exact:true}).click();await expect(page.locator('#main h1')).toHaveText('Research records and extended field recordings');await check();
 await trail.getByRole('button',{name:'Long-running environmental research',exact:true}).click();await expect(page.locator('#main h1')).toHaveText('Long-running environmental research');await check();
});

test('a failed record removal leaves the record editable instead of stranding an unsaved list',async({page})=>{
 await navigate(page,'All records');await page.locator('.records-table').getByRole('link',{name:'Watching a seed unfold',exact:true}).click();await page.getByRole('button',{name:'Edit record',exact:true}).click();
 // A saved record is removed from its Actions menu and confirmed in the removal dialog, which reports the failure.
 await page.context().route('**/research/records/remove',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({code:'IO',message:'Synthetic removal failure'})}));const actions=page.locator('[data-disclosure=record-actions]');await actions.locator('summary').click();await actions.getByRole('button',{name:'Remove record',exact:true}).click();
 const removal=page.getByRole('dialog',{name:'Remove record',exact:true});await removal.getByRole('button',{name:'Remove record',exact:true}).click();await expect(removal.getByRole('alert')).toHaveText('Synthetic removal failure');await removal.getByRole('button',{name:'Close',exact:true}).click();await expect(removal).not.toBeVisible();await expect(page.locator('.record-editing h1')).toHaveText('Watching a seed unfold');
 await page.context().unroute('**/research/records/remove');const summary=page.locator('.record-editing [data-record-edit-area=summary]'),writing=page.getByRole('dialog',{name:'Edit summary / context',exact:true});await summary.getByRole('button',{name:'Edit summary / context',exact:true}).click();await writing.locator('.ProseMirror').fill('Still editable');await writing.getByRole('button',{name:'Save changes',exact:true}).click();await expect(writing).not.toBeVisible();await expect(summary).toContainText('Still editable');
 expect((await new RecordWriting(f.book.storage).read({workspaceId:f.book.workspaceId,recordId:f.records[0].id,sectionId:null})).value.body).toEqual(paragraph('Still editable'));
});

test('a hovered side menu entry never looks like the current page',async({page})=>{
 const menu=page.locator('#main-navigation'),current=menu.locator('.nav-button.active').first(),other=menu.locator('.nav-button:not(.active)').filter({hasText:'Help'}).first();
 await expect(current).toBeVisible();await other.hover();
 const look=locator=>locator.evaluate(el=>{const style=getComputedStyle(el);return {background:style.backgroundColor,shadow:style.boxShadow,weight:style.fontWeight};});
 const hovered=await look(other),active=await look(current);
 // Only the current page has the accent tint and the bar at its edge; hover is a neutral tint.
 expect(hovered.background).not.toBe(active.background);expect(hovered.shadow).toBe('none');expect(active.shadow).not.toBe('none');
});
