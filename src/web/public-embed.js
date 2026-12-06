// Videos, music and maps from other websites on a published page, loaded only when a visitor asks:
// until then the page holds a card with the provider's name, a note on what loading it means,
// and a link to the original. On "Load", the player or map opens in a restricted frame. In a
// list's pop-up window, a track's Play link loads the music player when the visitor chooses it.
// Without scripts each stays a plain link. Only the listed providers' players are loaded.
export function enhancePublicEmbeds(doc){
 if(doc.documentElement.hasAttribute('data-embed-ready'))return;
 doc.documentElement.setAttribute('data-embed-ready','');
 // Written without backslash escapes, so the script's own text never resembles a local path.
 const number='-?[0-9]{1,3}(?:[.][0-9]{1,10})?';
 const allowed=[new RegExp('^https://www[.]youtube-nocookie[.]com/embed/[A-Za-z0-9_-]{11}(?:[?]start=[0-9]{1,6})?$'),new RegExp('^https://player[.]vimeo[.]com/video/[0-9]{1,12}[?]dnt=1$'),
  new RegExp('^https://www[.]openstreetmap[.]org/export/embed[.]html[?]bbox='+number+'%2C'+number+'%2C'+number+'%2C'+number+'&layer=mapnik(?:&marker='+number+'%2C'+number+')?$'),
  new RegExp('^https://bandcamp[.]com/EmbeddedPlayer/(?:album=[0-9]{1,12}/track=[0-9]{1,12}|album=[0-9]{1,12}|track=[0-9]{1,12})/size=large/bgcol=[0-9a-f]{6}/linkcol=[0-9a-f]{6}/artwork=none/tracklist=false/transparent=true/$')];
 for(const embed of doc.querySelectorAll('figure.site-embed[data-embed-src]')){
  const source=embed.getAttribute('data-embed-src');if(!allowed.some(pattern=>pattern.test(source)))continue;
  const card=doc.createElement('div'),note=doc.createElement('p'),button=doc.createElement('button');
  card.className='site-embed-card';note.className='site-embed-note';note.textContent=embed.getAttribute('data-embed-notice')??'';
  button.type='button';button.className='site-embed-load';button.textContent=embed.getAttribute('data-embed-load')??'Load';
  card.append(note,button);embed.querySelector('.site-embed-link')?.before(card);
  button.addEventListener('click',()=>{
   const frame=doc.createElement('iframe');
   frame.src=source;frame.title=embed.getAttribute('data-embed-title')||'';frame.loading='lazy';frame.referrerPolicy='strict-origin-when-cross-origin';
   frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox');frame.setAttribute('allow','fullscreen; picture-in-picture');frame.allowFullscreen=true;
   frame.className='site-embed-frame';card.replaceWith(frame);frame.focus?.();
  });
 }
 // In a list's pop-up window, choosing a track plays it in the window's own player: a new frame
 // each time, so the page's history stays as it was. Closing the window stops the music.
 const stop=(player,popup)=>{player.replaceChildren();player.hidden=true;for(const link of popup.querySelectorAll('a.website-feed-play[aria-current]'))link.removeAttribute('aria-current');};
 for(const popup of doc.querySelectorAll('.website-feed-details')){
  const player=popup.querySelector('[data-feed-player]');if(!player)continue;
  popup.addEventListener('toggle',event=>{if(event.newState==='closed')stop(player,popup);});
  for(const link of popup.querySelectorAll('a.website-feed-play[data-embed-src]')){
   const source=link.getAttribute('data-embed-src');if(!allowed.some(pattern=>pattern.test(source)))continue;
   link.removeAttribute('target');link.querySelector('.website-new-tab')?.remove();
   link.addEventListener('click',event=>{
    if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();stop(player,popup);
    const frame=doc.createElement('iframe');
    frame.src=source;frame.title=link.querySelector('.website-feed-play-name')?.textContent.trim()||'';frame.referrerPolicy='strict-origin-when-cross-origin';
    frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    player.append(frame);player.hidden=false;link.setAttribute('aria-current','true');
   });
  }
 }
}
// The look of the card and the frame, for the site's stylesheet.
export const embedCSS='.site-embed{margin:1.5rem 0}.site-embed-card,.site-embed-frame{display:block;inline-size:100%;aspect-ratio:var(--embed-ratio,16 / 9);border:0;border-radius:var(--corner-radius,.5rem)}.site-embed-card{display:grid;place-content:center;justify-items:center;gap:.75rem;padding:1.5rem;box-sizing:border-box;text-align:center;background:var(--page-surface,#f3f3f3);border:1px solid var(--page-border,#c8c8c8)}.site-embed-note{margin:0;max-inline-size:36rem}.site-embed-load{font:inherit;padding:.6rem 1.2rem;border:1px solid currentColor;border-radius:var(--corner-radius,.5rem);background:var(--accent,#2a6f97);color:#fff;cursor:pointer}.site-embed[data-embed="openstreetmap"]{--embed-ratio:4 / 3}.site-embed[data-embed="bandcamp"] .site-embed-card{aspect-ratio:auto;min-block-size:120px;padding-block:1rem}.site-embed[data-embed="bandcamp"] .site-embed-frame{aspect-ratio:auto;block-size:120px}.site-embed-link{display:inline-block;margin-block-start:.5rem}';
