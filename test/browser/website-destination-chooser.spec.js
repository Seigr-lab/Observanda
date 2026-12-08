import {test,expect} from '@playwright/test';
import {githubEditor} from './website-github-editor.js';
import {mountFilesEditor} from './mount-files-editor.js';
import {publishPanel} from './website-site-menu-helper.js';

// A synthetic GitHub where the signed-in account "example" belongs to the
// organization Example-lab, whose SiteNet repository is served by GitHub Pages
// from main at the top, at the custom domain example.org.
function organizationGithub(){
 const calls=[],json=body=>new Response(JSON.stringify(body));
 const repo=(name,extra={})=>({id:name.length,name,full_name:'Example-lab/'+name,private:false,archived:false,default_branch:'main',has_pages:false,owner:{login:'Example-lab',type:'Organization'},permissions:{push:true},...extra});
 const request=async url=>{
  const route=new URL(url).pathname;calls.push(route);
  if(route==='/user')return json({login:'example'});
  if(route==='/user/orgs')return json([{login:'Example-lab'}]);
  if(route==='/user/repos')return json([]);
  if(route==='/orgs/Example-lab/repos')return json([repo('SiteNet',{has_pages:true}),repo('drafts'),repo('readable',{permissions:{push:false}})]);
  if(route==='/repos/Example-lab/SiteNet')return json(repo('SiteNet',{has_pages:true}));
  if(route==='/repos/Example-lab/SiteNet/pages')return json({build_type:'legacy',source:{branch:'main',path:'/'},cname:'example.org',html_url:'https://example.org/'});
  if(route==='/users/Example-lab')return json({login:'Example-lab',type:'Organization'});
  return new Response('',{status:404});
 };
 return {request,calls};
}
async function openDestination(page){
 await mountFilesEditor(page);
 await (await publishPanel(page)).getByRole('button',{name:'Publishing destination',exact:true}).click();
 const form=page.locator('.website-files-publish');await expect(form.locator('[data-website-file-field="owner"]')).toBeVisible();
 return form;
}
const field=(form,key)=>form.locator('[data-website-file-field="'+key+'"]'+(key==='publicUrl'?'':'[data-destination-group="github"]'));

test('with no account connected, the destination asks GitHub for nothing and the connection panel says so',async({page})=>{
 const remote=organizationGithub(),e=await githubEditor(page,remote,{connected:false});
 try{
  const errors=[];page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  // Setting up the synthetic account may already have asked GitHub; only what the editor asks counts.
  const before=remote.calls.length;
  const form=await openDestination(page);
  await expect(page.locator('#github-connection')).toContainText('No GitHub account is connected');
  // No owners are listed, and no request reached GitHub for them.
  await expect(form.locator('#website-destination-owners option')).toHaveCount(0);
  expect(remote.calls.slice(before)).toEqual([]);expect(errors).toEqual([]);
 }finally{await e.close();}
});
test('a destination put back the way it was is not a change, and Discard drops one that is',async({page})=>{
 test.setTimeout(60000);
 const e=await githubEditor(page,organizationGithub(),{connected:false});
 try{
  let form=await openDestination(page);const discard=page.locator('[data-action="website-files-discard"]'),back=()=>page.getByRole('button',{name:'Back to the page',exact:true}).click();
  // Reopened in the same editor, so what it holds in memory is what is checked.
  const reopen=async()=>{await (await publishPanel(page)).getByRole('button',{name:'Publishing destination',exact:true}).click();const node=page.locator('.website-files-publish');await expect(node.locator('[data-website-file-field="owner"]')).toBeVisible();return node;};
  // Another kind of destination chosen and then GitHub again leaves nothing to save or to discard.
  await form.locator('[data-website-file-field="kind"]').selectOption('ssh');await form.locator('[data-website-file-field="kind"]').selectOption('github');
  await back();await expect(discard).toBeDisabled();
  // An owner typed but never saved can be discarded from the page, so the editor can be left without saving it.
  form=await reopen();await field(form,'owner').fill('someone');await back();
  await expect(discard).toBeEnabled();await discard.click();await page.getByRole('dialog').getByRole('button',{name:'Discard changes',exact:true}).click();
  await expect(discard).toBeDisabled();
  form=await reopen();await expect(field(form,'owner')).toHaveValue('');
 }finally{await e.close();}
});
test('a pasted GitHub address is split into owner and repository, and a refused field is marked and named',async({page})=>{
 const e=await githubEditor(page,organizationGithub());
 try{
  const form=await openDestination(page);
  await field(form,'owner').fill('https://github.com/Example-lab/SiteNet.git');await field(form,'owner').press('Tab');
  await expect(field(form,'owner')).toHaveValue('Example-lab');await expect(field(form,'repository')).toHaveValue('SiteNet');
  await expect(page.locator('[data-website-files-notice]')).toContainText('The GitHub address was split into owner Example-lab and repository SiteNet.');
  await field(form,'publicUrl').fill('example.org');await field(form,'publicUrl').press('Tab');
  await expect(field(form,'publicUrl')).toHaveValue('https://example.org');
  // The server refuses the branch; the form marks it, explains it beside it and moves there.
  await field(form,'branch').fill('gh pages');
  await form.getByRole('button',{name:'Save destination',exact:true}).click();
  const branch=field(form,'branch');
  await expect(branch).toHaveAttribute('aria-invalid','true');await expect(branch).toBeFocused();
  const reason='Branch can hold only letters, numbers, hyphens and underscores, such as main.';
  await expect(form.locator('[data-destination-issue="github.branch"]')).toHaveText(reason);
  await expect(branch).toHaveAttribute('aria-describedby','website-destination-issue-github-branch');
  await expect(page.locator('[data-website-files-status]')).toContainText('The destination was not saved. '+reason);
  expect((await e.request('/api/website-files/destination',{siteId:e.site.id})).configured).toBe(false);
  // Correcting the field clears its mark, and the destination saves.
  await branch.fill('main');
  await expect(branch).not.toHaveAttribute('aria-invalid','true');await expect(form.locator('[data-destination-issue]')).toHaveCount(0);
  await form.getByRole('button',{name:'Save destination',exact:true}).click();
  await expect.poll(async()=>(await e.request('/api/website-files/destination',{siteId:e.site.id})).configured).toBe(true);
  const saved=await e.request('/api/website-files/destination',{siteId:e.site.id});
  expect([saved.config.github.owner,saved.config.github.repository,saved.config.github.branch,saved.config.publicUrl]).toEqual(['Example-lab','SiteNet','main','https://example.org']);
 }finally{await page.close();await e.close();}
});

test('choosing an organization and one of its repositories fills the destination, and the connection check shows what GitHub answered',async({page})=>{
 const remote=organizationGithub(),e=await githubEditor(page,remote);
 try{
  const form=await openDestination(page);
  // The account and its organization are offered as owners.
  await expect(form.locator('#website-destination-owners option')).toHaveCount(2);
  expect(await form.locator('#website-destination-owners option').evaluateAll(options=>options.map(option=>[option.value,option.label]))).toEqual([['example','Your account'],['Example-lab','Organization']]);
  await field(form,'owner').fill('Example-lab');await field(form,'owner').press('Tab');
  // Only the repositories this account can push to are offered.
  await expect(form.locator('[data-destination-repositories-status]')).toHaveText('2 repositories of Example-lab accept publications from this account. Type to filter, or type a new name to create it.');
  expect(await form.locator('#website-destination-repositories option').evaluateAll(options=>options.map(option=>option.value))).toEqual(['drafts','SiteNet']);
  await field(form,'branch').fill('observanda-site');
  await field(form,'repository').fill('SiteNet');await field(form,'repository').press('Tab');
  await expect(field(form,'branch')).toHaveValue('main');await expect(field(form,'directory')).toHaveValue('');
  await expect(form.locator('[data-website-file-field="pages"]')).toBeChecked();await expect(field(form,'publicUrl')).toHaveValue('https://example.org/');
  await expect(page.locator('[data-website-files-notice]')).toContainText('Branch, folder, GitHub Pages and public address were filled in from Example-lab/SiteNet. Save the destination to keep them.');
  const check=page.locator('#github-connection [data-github-check]');
  await expect(check).toContainText('example can publish to Example-lab/SiteNet.');
  // Nothing is saved until the author saves.
  expect((await e.request('/api/website-files/destination',{siteId:e.site.id})).configured).toBe(false);
  await form.getByRole('button',{name:'Save destination',exact:true}).click();
  await expect.poll(async()=>(await e.request('/api/website-files/destination',{siteId:e.site.id})).config.github).toEqual({owner:'Example-lab',repository:'SiteNet',branch:'main',pages:true,directory:''});

  // Check connection status asks GitHub and always shows a dated result.
  const before=remote.calls.filter(route=>route==='/user').length;
  await page.getByRole('button',{name:'Check connection status',exact:true}).click();
  await expect(check).toContainText('Checked ');
  await expect(check).toContainText('GitHub confirms that this connection signs in as example.');
  await expect(check).toContainText('GitHub Pages serves branch main, folder /.');await expect(check).toContainText('Custom domain: example.org.');
  expect(remote.calls.filter(route=>route==='/user').length).toBeGreaterThan(before);
  await expect(check).toHaveAttribute('role','status');

  // A repository the account cannot see names the problem and the organization's possible approval.
  await field(form,'repository').fill('hidden-site');await field(form,'repository').press('Tab');
  await page.getByRole('button',{name:'Check connection status',exact:true}).click();
  await expect(check).toContainText('GitHub shows example no repository named Example-lab/hidden-site.');
  await expect(check).toContainText('If Example-lab is an organization, it may need to approve Git Credential Manager');
  await expect(check.getByRole('link',{name:'Manage authorization on GitHub',exact:true})).toHaveAttribute('href','https://github.com/settings/applications');
 }finally{await page.close();await e.close();}
});
