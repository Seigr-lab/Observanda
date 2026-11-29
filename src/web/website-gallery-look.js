// How an image gallery looks on a published page, chosen without code: a ready-made
// style, then its layout, tile shape, spacing, corners, hover effect and captions.
// Each choice is a class on the gallery; the rules below go into the site's
// stylesheet once. A gallery without these classes keeps the classic grid.
export const galleryLookOptions={
 layout:['grid','masonry','featured','strip'],
 shape:['original','square','landscape','portrait','wide'],
 gap:['none','small','medium','large'],
 corners:['square','rounded','round'],
 hover:['none','zoom','lift','colour'],
 captions:['below','overlay','hover'],
 size:['small','medium','large']
};
const defaults={layout:'grid',shape:'original',gap:'medium',corners:'square',hover:'none',captions:'below',size:'medium'};
export const defaultGalleryLook=()=>({...defaults});
// Ready-made styles: each sets every choice, so one pick gives a whole, coherent look.
export const galleryPresets={
 classic:{...defaults},
 masonry:{layout:'masonry',shape:'original',gap:'small',corners:'rounded',hover:'zoom',captions:'hover',size:'medium'},
 featured:{layout:'featured',shape:'square',gap:'small',corners:'rounded',hover:'zoom',captions:'overlay',size:'medium'},
 strip:{layout:'strip',shape:'landscape',gap:'small',corners:'rounded',hover:'none',captions:'below',size:'medium'},
 cards:{layout:'grid',shape:'landscape',gap:'large',corners:'round',hover:'lift',captions:'below',size:'medium'}
};
const keys=Object.keys(galleryLookOptions);
export function readGalleryLook(classes=''){
 const look=defaultGalleryLook();
 for(const token of classes.split(/\s+/)){
  const match=/^gallery-(layout|shape|gap|corners|hover|captions|size)-([a-z]+)$/.exec(token);
  if(match&&galleryLookOptions[match[1]].includes(match[2]))look[match[1]]=match[2];
 }
 return look;
}
export function galleryPresetOf(look){return Object.entries(galleryPresets).find(([,preset])=>keys.every(key=>preset[key]===look[key]))?.[0]??null;}
export function applyGalleryLook(node,look){
 for(const token of [...node.classList])if(/^gallery-(layout|shape|gap|corners|hover|captions|size)-/.test(token))node.classList.remove(token);
 // The classic look needs no classes, so galleries made before these choices are unchanged.
 for(const key of keys)if(look[key]!==defaults[key])node.classList.add('gallery-'+key+'-'+look[key]);
}

const g='.site-gallery';
const ratios={square:'1',landscape:'4 / 3',portrait:'3 / 4',wide:'16 / 9'};
// A picture's own framing (website-image-frame.js) still wins over the gallery's shape.
const ownFrame=':not(.wi-ratio-square,.wi-ratio-landscape,.wi-ratio-portrait,.wi-ratio-wide)';
export const galleryLookCSS='\n'+[
 g+'{--gallery-gap:1rem;gap:var(--gallery-gap)}',
 g+'.gallery-columns-1{--gallery-columns:1}'+g+'.gallery-columns-2{--gallery-columns:2}'+g+'.gallery-columns-3{--gallery-columns:3}'+g+'.gallery-columns-4{--gallery-columns:4}',
 // Picture size: the smallest width of a picture when as many columns as fit are shown, in a film strip and in masonry.
 g+'{--gallery-min:15rem}'+g+'.gallery-size-small{--gallery-min:10rem}'+g+'.gallery-size-large{--gallery-min:22rem}',
 g+'.gallery-columns-auto{grid-template-columns:repeat(auto-fill,minmax(min(var(--gallery-min),100%),1fr))}'+g+'.gallery-layout-masonry.gallery-columns-auto{columns:var(--gallery-min)}'+g+'.gallery-layout-strip.gallery-columns-auto{grid-auto-columns:var(--gallery-min)}',
 g+'.gallery-gap-none{--gallery-gap:0}'+g+'.gallery-gap-small{--gallery-gap:.5rem}'+g+'.gallery-gap-large{--gallery-gap:2rem}',
 g+'>figure{position:relative}'+g+'>figure>a{display:block;overflow:hidden}'+g+' img{display:block}',
 g+'{--gallery-radius:0}'+g+'.gallery-corners-rounded{--gallery-radius:var(--corner-radius,.5rem)}'+g+'.gallery-corners-round{--gallery-radius:1.25rem}'+g+'>figure,'+g+'>figure>a,'+g+' img{border-radius:var(--gallery-radius)}',
 ...Object.entries(ratios).map(([key,ratio])=>g+'.gallery-shape-'+key+':not(.gallery-layout-masonry) img'+ownFrame+'{width:100%;height:auto;aspect-ratio:'+ratio+';object-fit:cover;object-position:var(--wi-x,50%) var(--wi-y,50%)}'),
 // Masonry: pictures keep their own shape and stack in columns like bricks.
 g+'.gallery-layout-masonry{display:block;columns:var(--gallery-columns,3);column-gap:var(--gallery-gap)}'+g+'.gallery-layout-masonry>figure{break-inside:avoid;margin:0 0 var(--gallery-gap)}'+g+'.gallery-layout-masonry img{width:100%;height:auto}',
 // Featured: the first picture takes a double-size tile.
 g+'.gallery-layout-featured{grid-auto-flow:dense}'+g+'.gallery-layout-featured>figure:first-child{grid-column:span 2;grid-row:span 2}'+g+'.gallery-layout-featured>figure:first-child>a,'+g+'.gallery-layout-featured>figure:first-child img{height:100%}'+g+'.gallery-layout-featured>figure:first-child img{aspect-ratio:auto;object-fit:cover}',
 // Film strip: one row that scrolls sideways, each picture snapping into place.
 g+'.gallery-layout-strip{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:max(12rem,calc((100% - (var(--gallery-columns,3) - 1) * var(--gallery-gap)) / var(--gallery-columns,3)));overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;padding-block-end:.5rem}'+g+'.gallery-layout-strip>figure{scroll-snap-align:start}',
 // Captions over the picture, always or when it is pointed at (always on touch screens).
 g+':is(.gallery-captions-overlay,.gallery-captions-hover)>figure>figcaption{position:absolute;inset:auto 0 0;margin:0;padding:1.5rem .75rem .6rem;color:#fff;background:linear-gradient(transparent,rgb(0 0 0 / .7));pointer-events:none;border-end-start-radius:var(--gallery-radius);border-end-end-radius:var(--gallery-radius)}',
 g+'.gallery-layout-masonry:is(.gallery-captions-overlay,.gallery-captions-hover)>figure>figcaption{inset:auto 0 0}',
 '@media(hover:hover){'+g+'.gallery-captions-hover>figure>figcaption{opacity:0;transition:opacity .25s}'+g+'.gallery-captions-hover>figure:is(:hover,:focus-within)>figcaption{opacity:1}}',
 // Effects when a picture is pointed at, only for visitors who have not asked for less motion.
 '@media(hover:hover) and (prefers-reduced-motion:no-preference){'+
  g+'.gallery-hover-zoom img{transition:transform .45s ease}'+g+'.gallery-hover-zoom>figure:is(:hover,:focus-within) img{transform:scale(1.06)}'+
  g+'.gallery-hover-lift>figure{transition:transform .25s ease,box-shadow .25s ease}'+g+'.gallery-hover-lift>figure:is(:hover,:focus-within){transform:translateY(-4px);box-shadow:0 .75rem 1.5rem rgb(0 0 0 / .18)}}',
 '@media(hover:hover){'+g+'.gallery-hover-colour img{filter:grayscale(1);transition:filter .45s ease}'+g+'.gallery-hover-colour>figure:is(:hover,:focus-within) img{filter:none}}',
 // Small screens: fewer columns; the featured picture spans the row; the strip keeps scrolling.
 '@media(max-width:600px){'+g+'.gallery-layout-masonry{columns:2}'+g+'.gallery-layout-featured>figure:first-child{grid-column:auto;grid-row:auto}'+g+'.gallery-layout-strip{grid-template-columns:none;grid-auto-columns:80%}}'
].join('')+'\n';

// The gallery's columns: a number, or "auto" for as many as the picture size allows.
export const galleryColumnChoices=['1','2','3','4','auto'];
export const readGalleryColumns=classes=>/(?:^|\s)gallery-columns-([1-4]|auto)(?:\s|$)/.exec(classes)?.[1]??'3';
export function applyGalleryColumns(node,value){
 if(!galleryColumnChoices.includes(value))return;
 node.classList.remove(...[...node.classList].filter(token=>/^gallery-columns-/.test(token)));node.classList.add('gallery-columns-'+value);
}
// Every choice of a gallery's look with its label, for any control that offers them.
export function galleryLookFields(t){
 return {
  preset:{label:t('galleryStyle'),custom:t('galleryStyleCustom'),options:Object.keys(galleryPresets).map(key=>[key,t('galleryPreset_'+key)])},
  parts:Object.entries(galleryLookOptions).map(([part,values])=>({part,label:t('galleryLook_'+part),options:values.map(value=>[value,t('galleryLook_'+part+'_'+value)])})),
  columns:{label:t('columns'),options:galleryColumnChoices.map(value=>[value,value==='auto'?t('galleryColumnsAuto'):value])}
 };
}
