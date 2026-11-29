import {expect} from '@playwright/test';

// Opens a page of the website in the editor the way an author does: the page finder in
// the bar, its search, then the page in the results. `path` is the page's file path.
export async function openWebsitePage(page,path){
 const finder=page.locator('[data-website-page-finder]');
 if(!await finder.locator('[data-page-finder-panel]').count())await finder.locator('[data-page-finder-toggle]').click();
 const panel=finder.locator('[data-page-finder-panel]');
 await panel.locator('[data-page-finder-search]').fill(path);
 await panel.locator('[data-page-finder-open="'+path+'"]').click();
}

// The page finder; its data-current attribute is the path of the page open in the editor.
export const websitePageFinder=page=>page.locator('[data-website-page-finder]');

// Every page the finder lists for a search (all pages when the search is empty), as paths.
export async function websitePagePaths(page,search=''){
 const finder=websitePageFinder(page);
 if(!await finder.locator('[data-page-finder-panel]').count())await finder.locator('[data-page-finder-toggle]').click();
 await finder.locator('[data-page-finder-search]').fill(search);
 const paths=await finder.locator('[data-page-finder-open]').evaluateAll(nodes=>nodes.map(node=>node.dataset.pageFinderOpen));
 await page.keyboard.press('Escape');await expect(finder.locator('[data-page-finder-panel]')).toHaveCount(0);
 return paths;
}
