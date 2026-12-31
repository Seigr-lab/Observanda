import {test,expect} from '@playwright/test';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {labBookWorkspace,sampleRecords} from '../lab-book-fixture.js';
import {testServer} from '../device-fixture.js';
import {markdownRichText} from '../../src/agent-markdown.js';
import {convertPublicationRecord} from '../../src/publication-conversion-render.js';
import {compilePdfDocument} from '../../src/pdf-document-renderer.js';
import {embedPdfFonts} from '../../src/pdf-font-assets.js';
import {pdfLayoutPreset} from '../../src/web/pdf-layout-model.js';
import {routeRecordCopy} from './record-copy-page.js';

// Scientific notation written by an agent in Markdown, or typed by a person in the record
// editor, reads the same in the app's reading view, on a website page and in a PDF.
// A bold label holding code, as agents write setting names.
const notation='**`R1`:** the leak resistor.\n\nThe leak is 5×10^-3^ of V~0~ through 100 GΩ at 25 °C.\n\n$$ Voltage across the capacitor left alone\nV(t) = V_0 \\exp\\left(-\\frac{t}{R C}\\right)\n$$';
const work=path.resolve('.local','probes','work');

test('scientific notation is typed easily and reads the same in the app, on websites and in PDFs',async({page,browser})=>{
 test.setTimeout(180000);page.setDefaultTimeout(20000);
 await mkdir(work,{recursive:true});
 const directory=await mkdtemp(path.join(work,'scientific-notation-')),sectionId=randomUUID(),errors=[];
 let fixture,app;page.on('pageerror',error=>errors.push(error.message));
 try{
  fixture=await labBookWorkspace(directory,{records:notebookId=>sampleRecords(notebookId).map((r,i)=>i===0?{...r,share:true,sections:[{id:sectionId,title:'Model',body:markdownRichText(notation),share:true}]}:r)});
  const record=fixture.records[0];
  app=await testServer({root:fixture.root,deviceStore:fixture.deviceStore,port:0,preferencesFile:path.join(directory,'preferences.json')});
  await page.goto(app.url);await expect(page.getByRole('heading',{name:'Dashboard',exact:true})).toBeVisible();
  await page.goto(app.origin+'/#/owners/'+fixture.project.id+'/books/'+fixture.book.id+'/records/'+record.id+'/read/'+sectionId);
  const section=page.locator('#record-section-'+sectionId);
  // The reading view: a real superscript and subscript, the units as written, a typeset formula.
  await expect(section.locator('strong code, code strong')).toHaveText('R1');await expect(section.locator('sup')).toHaveText('-3');await expect(section.locator('sub')).toHaveText('0');
  await expect(section).toContainText('100 GΩ at 25 °C');await expect(section.locator('.book-equation math')).toHaveCount(1);
  await expect(section.locator('.book-equation figcaption')).toHaveText('Voltage across the capacitor left alone');

  // People type the same notation in the editor, and find signs and formulas in the toolbar.
  await page.getByRole('button',{name:'Edit record',exact:true}).click();await section.getByRole('button',{name:'Edit section',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Edit writing section',exact:true}),editor=dialog.locator('.ProseMirror');
  await editor.locator('p').nth(1).click();await page.keyboard.press('End');
  await page.keyboard.type(' Area in m^2^, flow in m^3^/s and C~soak~ ');
  await expect(editor.locator('sup')).toHaveText(['-3','2','3']);await expect(editor.locator('sub')).toHaveText(['0','soak']);
  await expect(editor).not.toContainText('m^2^');
  // Bold code pasted from another page keeps both.
  await editor.evaluate(node=>{const data=new DataTransfer();data.setData('text/html','<strong><code>R2</code>:</strong>');data.setData('text/plain','R2:');node.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));});
  await expect(editor.locator('strong code, code strong')).toHaveText(['R1','R2']);
  const symbols=dialog.locator('.text-symbols');await symbols.locator('summary').click();
  await expect(symbols).toContainText('Type ^2^ for a superscript and ~0~ for a subscript');
  await symbols.getByRole('button',{name:'µ',exact:true}).click();await expect(editor).toContainText('Csoak R2:µ');
  // A formula: written in TeX with symbol buttons, previewed as it is written, refused while it cannot be typeset.
  await editor.locator('p').nth(1).click();await page.keyboard.press('End');
  await dialog.getByRole('button',{name:'Book content',exact:true}).click();
  const panel=page.getByRole('dialog',{name:'Book content',exact:true});
  await panel.getByLabel('Content kind').selectOption('book_equation');
  expect(errors).toEqual([]);
  const source=panel.getByLabel('Original source',{exact:true});
  await source.fill(String.raw`\frac{1}{2`);await expect(panel.locator('[data-equation-status]')).toHaveText('This formula cannot be shown yet. Check its TeX.');
  await panel.getByLabel('Accessible description').fill('Insulation resistance');
  await panel.getByRole('button',{name:'Apply content'}).click();await expect(panel.locator('[data-book-error]')).toHaveText('This formula cannot be shown yet. Check its TeX.');
  await source.fill('R = 100\\,\\text{G}');await source.press('End');await panel.getByRole('button',{name:'Ω',exact:true}).click();
  await expect(source).toHaveValue('R = 100\\,\\text{G}\\Omega ');
  await expect(panel.locator('[data-equation-preview] math')).toHaveCount(1);await expect(panel.locator('[data-equation-status]')).toHaveText('');
  await panel.getByRole('button',{name:'Apply content'}).click();await expect(panel).toHaveCount(0);
  await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).not.toBeVisible();
  await page.reload();
  // The editor kept the bold around the code when it saved.
  await expect(section.locator('strong code, code strong')).toHaveText(['R1','R2']);
  await expect(section.locator('sup')).toHaveText(['-3','2','3']);await expect(section.locator('sub')).toHaveText(['0','soak']);
  await expect(section.locator('.book-equation math')).toHaveCount(2);await expect(section).toContainText('µ');

  // The website page shows the same notation.
  const book=(await fixture.book.storage.read()).book,saved=book.entries.find(entry=>entry.id===record.id);
  const copy=await convertPublicationRecord(fixture.book.storage,book,saved),context=await browser.newContext(),published=await context.newPage();
  try{
   await published.goto(await routeRecordCopy(context,'https://notation.invalid',copy));
   await expect(published.locator('strong code, code strong')).toHaveText(['R1','R2']);await expect(published.locator('sup')).toHaveText(['-3','2','3']);await expect(published.locator('sub')).toHaveText(['0','soak']);
   await expect(published.locator('body')).toContainText('100 GΩ at 25 °C');await expect(published.locator('.book-equation math')).toHaveCount(2);
  }finally{await context.close();}

  // The PDF typesets the same text and formulas with its own offline fonts, in the default PDF
  // font; µ, which that font lacks, prints from the bundled fallback font.
  const pdf=await embedPdfFonts(await compilePdfDocument({version:1,id:randomUUID(),name:'Notation',language:'en',direction:'ltr',layout:pdfLayoutPreset()},[{id:randomUUID(),title:'Model',content:saved.sections[0].body,layout:null,start:null}]));
  const printed=await browser.newPage();
  try{
   await printed.setContent(pdf.html);await printed.emulateMedia({media:'print'});
   await expect(printed.locator('strong code, code strong')).toHaveText(['R1','R2']);await expect(printed.locator('sup')).toHaveText(['-3','2','3']);await expect(printed.locator('sub')).toHaveText(['0','soak']);
   await expect(printed.locator('.book-equation .katex-html')).toHaveCount(2);
   for(const box of await printed.locator('.book-equation .katex-html').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().height)))expect(box).toBeGreaterThan(10);
   await printed.evaluate(()=>document.fonts.ready);
   expect(await printed.evaluate(()=>[...document.fonts].some(font=>font.family.includes('KaTeX')&&font.status==='loaded'))).toBe(true);
   // Every character of the text, µ included, is drawn with an embedded font, never a system font.
   const cdp=await printed.context().newCDPSession(printed);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
   const {root}=await cdp.send('DOM.getDocument',{depth:-1}),{nodeIds}=await cdp.send('DOM.querySelectorAll',{nodeId:root.nodeId,selector:'p'});
   const used=[];for(const nodeId of nodeIds)used.push(...(await cdp.send('CSS.getPlatformFontsForNode',{nodeId})).fonts);
   expect(used.length).toBeGreaterThan(0);expect(used.filter(font=>!font.isCustomFont)).toEqual([]);
   expect(await printed.locator('p').filter({hasText:'µ'}).count()).toBeGreaterThan(0);
  }finally{await printed.close();}
  expect(errors).toEqual([]);
 }finally{
  await app?.close();if(fixture)await fixture.close();
  if(path.dirname(directory)!==work||!path.basename(directory).startsWith('scientific-notation-'))throw Error('Unexpected disposable folder');
  await rm(directory,{recursive:true,force:true,maxRetries:10,retryDelay:100});
 }
});
