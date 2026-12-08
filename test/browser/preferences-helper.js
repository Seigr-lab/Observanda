import {expect} from '@playwright/test';
export async function preferences(page, tab) {
 const select=page.getByLabel('Preferences section',{exact:true});if(await select.isVisible()){await select.selectOption({label:tab});return;}
 const target=page.locator('.preferences-tabs').getByRole('button',{name:tab,exact:true});
 if(!await target.isVisible())await navigate(page,'Preferences');
 await page.locator('.preferences-heading').waitFor({state:'visible'});
 if(await select.isVisible())await select.selectOption({label:tab});else await target.click();
}
export async function editWorkspace(page){await preferences(page,'General');}

// Website editor opens the website files editor in the app frame. It opens the
// workspace's default website once saved-website preparation has produced it.
// Returns the opened website's id, or null when the unsaved-changes guard asks first.
export async function openDefaultWebsite(page){
 const guard=page.locator('#leave-dialog[open]'),files=page.locator('[data-website-files-app]');
 await expect(files.or(guard)).toBeVisible();if(await guard.isVisible())return null;
 // A workspace starts without websites; the first one is created from the editor.
 const canvas=files.locator('#website-files-canvas'),create=files.getByRole('button',{name:'New website',exact:true});
 await expect(canvas.or(create).first()).toBeVisible({timeout:60000});
 if(!await canvas.isVisible()){await create.click();await files.getByLabel('Website name',{exact:true}).fill('Website');await files.locator('[data-website-files-form] button[type=submit]').click();}
 await expect(canvas).toBeVisible({timeout:60000});
 // A website's editor has its own address; an editor still closing from an earlier step does not count.
 await expect(page).toHaveURL(/\/websites\/[a-f0-9-]{36}\/editor$/,{timeout:60000});
 await expect(files.locator('[data-website-files-status]')).toHaveText('Website saved.');
 return /\/websites\/([a-f0-9-]{36})\/editor/.exec(page.url())[1];
}

export async function navigate(page,name){
 // All records is opened from the Dashboard's own button, which leaves the open project or lab book first.
 if(name==='All records'){
  const records=page.locator('main').getByRole('button',{name,exact:true}).first();
  if(!await records.isVisible())await navigate(page,'Dashboard');
  await records.click();return;
 }
 await page.getByRole('button',{name:'Menu',exact:true}).waitFor({state:'visible'});
 const target=page.locator('#main-navigation').getByRole('button',{name:name==='Websites'?'Website editor':name,exact:true});
 if(!await target.isVisible())await page.getByRole('button',{name:'Menu',exact:true}).click();
 await target.click();if(name==='Website editor')await openDefaultWebsite(page);
}

// The Publishing page lists every website; its Publish button opens that website's
// reviewed publish steps in the website editor.
export async function publishWebsite(page,name='Field notes'){
 await navigate(page,'Publishing');
 await page.locator('main').getByRole('button',{name:'Publish '+name,exact:true}).click({timeout:60000});
 await expect(page).toHaveURL(/\/websites\/[a-f0-9-]{36}\/publishing$/,{timeout:60000});
}

// Commands that act on the open workspace (copy, move, portable copy, backup status,
// inventory check) are on the Workspaces page, below the list of workspaces.
export async function workspaceCommands(page){
 await navigate(page,'Workspaces');
 await expect(page.locator('main').getByRole('heading',{name:'Workspace storage',exact:true})).toBeVisible();
}
