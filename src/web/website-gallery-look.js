// How an image gallery looks on a published page, chosen without code: a ready-made
// style, then its layout, sizes, tile shape and outline, frame, colour treatment,
// effects and captions, and for each picture its own treatment, place and turn.
// Published pages allow no inline styles, so every choice is a class: a fixed choice
// has its rule in galleryLookCSS, and a number (a size in pixels, a position) gets one
// small rule of its own in the site's stylesheet the first time it is used.
// A gallery without these classes keeps the classic grid.
export const galleryLookOptions={
 layout:['grid','masonry','justified','mosaic','featured','spotlight','carousel','strip','collage'],
 pattern:['bento','quilt','tall','wide'],
 shape:['original','square','landscape','portrait','wide','tall','panorama'],
 mask:['none','circle','ellipse','hexagon','octagon','diamond','arch','leaf','blob','star'],
 box:['landscape','square','wide','panorama','portrait','tall'],
 outline:['none','rounded','circle','ellipse','hexagon','octagon','diamond','arch','leaf','blob','star'],
 gap:['none','small','medium','large'],
 corners:['square','rounded','round'],
 frame:['none','line','shadow','deep','mat','polaroid'],
 filter:['none','grey','sepia','vintage','faded','vivid','contrast','noir','warm','cool','dark','bright','dreamy','tint'],
 hover:['none','zoom','lift','colour','tilt','brighten','focus','pop'],
 reveal:['none','fade','rise','zoom','slide','turn'],
 captions:['below','overlay','hover','hidden'],
 size:['small','medium','large'],
 align:['center','start','end']
};
const defaults={layout:'grid',pattern:'bento',shape:'original',mask:'none',box:'landscape',outline:'none',gap:'medium',corners:'square',frame:'none',filter:'none',hover:'none',reveal:'none',captions:'below',size:'medium',align:'center'};
export const defaultGalleryLook=()=>({...defaults});
// Ready-made styles: each sets every choice, so one pick gives a whole, coherent look.
// A style that needs a number of columns sets it too.
export const galleryPresets={
 classic:{...defaults},
 masonry:{...defaults,layout:'masonry',gap:'small',corners:'rounded',hover:'zoom',captions:'hover'},
 featured:{...defaults,layout:'featured',shape:'square',gap:'small',corners:'rounded',hover:'zoom',captions:'overlay'},
 strip:{...defaults,layout:'strip',shape:'landscape',gap:'small',corners:'rounded'},
 cards:{...defaults,shape:'landscape',gap:'large',corners:'round',hover:'lift'},
 justified:{...defaults,layout:'justified',gap:'small',hover:'brighten',captions:'hover',reveal:'fade'},
 mosaic:{...defaults,layout:'mosaic',gap:'small',corners:'rounded',hover:'zoom',captions:'overlay',reveal:'rise'},
 spotlight:{...defaults,layout:'spotlight',gap:'small',corners:'rounded'},
 carousel:{...defaults,layout:'carousel',shape:'wide',corners:'rounded',captions:'overlay',columns:'1'},
 collage:{...defaults,layout:'collage',frame:'polaroid',hover:'pop',captions:'below'},
 polaroids:{...defaults,shape:'square',gap:'large',frame:'polaroid',hover:'tilt',reveal:'turn'},
 circles:{...defaults,shape:'square',mask:'circle',gap:'large',hover:'zoom',captions:'below',reveal:'zoom'},
 honeycomb:{...defaults,shape:'square',mask:'hexagon',gap:'none',hover:'brighten',captions:'hidden'},
 vintage:{...defaults,layout:'masonry',gap:'medium',frame:'mat',filter:'vintage',hover:'colour'},
 noir:{...defaults,layout:'justified',gap:'none',filter:'noir',hover:'focus',captions:'hover'},
 tinted:{...defaults,layout:'mosaic',pattern:'quilt',gap:'small',filter:'tint',hover:'colour',captions:'overlay'}
};
const keys=Object.keys(galleryLookOptions),lookPattern=new RegExp('^gallery-('+keys.join('|')+')-([a-z]+)$'),lookPrefix=new RegExp('^gallery-('+keys.join('|')+')-');
export function readGalleryLook(classes=''){
 const look=defaultGalleryLook();
 for(const token of classes.split(/\s+/)){
  const match=lookPattern.exec(token);
  if(match&&galleryLookOptions[match[1]].includes(match[2]))look[match[1]]=match[2];
 }
 return look;
}
export function galleryPresetOf(look){return Object.entries(galleryPresets).find(([,preset])=>keys.every(key=>preset[key]===look[key]))?.[0]??null;}
export function applyGalleryLook(node,look){
 for(const token of [...node.classList])if(lookPrefix.test(token))node.classList.remove(token);
 // The classic look needs no classes, so galleries made before these choices are unchanged.
 for(const key of keys)if(look[key]!==defaults[key]&&galleryLookOptions[key].includes(look[key]))node.classList.add('gallery-'+key+'-'+look[key]);
 if(look.columns)applyGalleryColumns(node,look.columns);
}

// Sizes in pixels and each picture's own values. A class carries the number
// (gallery-min-180, gp-r-m8 for minus 8 degrees); galleryValueRule writes its rule.
export const galleryNumbers={
 min:{min:40,max:1200,step:10,unit:'px',property:'--gallery-min'},
 max:{min:40,max:2400,step:10,unit:'px',property:'--gallery-max'},
 row:{min:40,max:1600,step:10,unit:'px',property:'--gallery-row-set'},
 width:{min:160,max:3200,step:10,unit:'px',property:'--gallery-width'}
};
export const pictureNumbers={
 x:{min:-50,max:100,step:1,unit:'%',property:'--gp-x'},
 y:{min:-50,max:100,step:1,unit:'%',property:'--gp-y'},
 w:{min:5,max:100,step:1,unit:'%',property:'--gp-w'},
 r:{min:-180,max:180,step:1,unit:'°',property:'--gp-r',css:'deg'},
 z:{min:1,max:99,step:1,unit:'',property:'--gp-z'},
 ar:{min:10,max:1000,step:1,unit:'',property:'--gp-ar',scale:100}
};
const numberToken=value=>(value<0?'m':'')+Math.abs(value);
const tokenNumber=token=>token.startsWith('m')?-Number(token.slice(1)):Number(token);
const valueClass=/^(gallery|gp)-([a-z]+)-(m?\d+)$/;
function numberSpec(kind,name){return (kind==='gallery'?galleryNumbers:pictureNumbers)[name]??null;}
export function readNumber(node,kind,name){
 const prefix=(kind==='gallery'?'gallery-':'gp-')+name+'-';
 for(const token of node.classList){if(!token.startsWith(prefix))continue;const value=tokenNumber(token.slice(prefix.length));if(Number.isFinite(value))return value;}
 return null;
}
// An empty or invalid value takes the number away; others are kept within the allowed range.
export function applyNumber(node,kind,name,value){
 const spec=numberSpec(kind,name),prefix=(kind==='gallery'?'gallery-':'gp-')+name+'-';if(!spec)return;
 for(const token of [...node.classList])if(token.startsWith(prefix)&&valueClass.test(token))node.classList.remove(token);
 if(value===null||value===''||!Number.isFinite(Number(value)))return;
 const number=Math.min(spec.max,Math.max(spec.min,Math.round(Number(value)/spec.step)*spec.step));
 node.classList.add(prefix+numberToken(number));
}
export function galleryValueRule(token){
 const match=valueClass.exec(token);if(!match)return null;
 const [,kind,name,raw]=match,spec=numberSpec(kind,name);if(!spec)return null;
 const value=tokenNumber(raw);if(!Number.isFinite(value)||value<spec.min||value>spec.max)return null;
 const shown=spec.scale?String(value/spec.scale):value+(spec.css??spec.unit);
 return kind==='gallery'?'.site-gallery.'+token+'{'+spec.property+':'+shown+'}':'.site-gallery>figure.'+token+'{'+spec.property+':'+shown+'}';
}
// Each picture's own choices, which win over the gallery's.
export const pictureOptions={
 filter:['gallery',...galleryLookOptions.filter],
 mask:['gallery',...galleryLookOptions.mask],
 tile:['normal','wide','tall','big','hero']
};
export function readPictureChoice(figure,name){
 for(const token of figure.classList){const match=/^gp-(filter|mask|tile)-([a-z]+)$/.exec(token);if(match&&match[1]===name&&pictureOptions[name].includes(match[2]))return match[2];}
 return pictureOptions[name][0];
}
export function applyPictureChoice(figure,name,value){
 if(!pictureOptions[name]?.includes(value))return;
 for(const token of [...figure.classList])if(token.startsWith('gp-'+name+'-')&&!valueClass.test(token))figure.classList.remove(token);
 if(value!==pictureOptions[name][0])figure.classList.add('gp-'+name+'-'+value);
}
// The shape of a picture, kept on its figure for layouts that size pictures by it.
export function applyPictureRatio(figure){
 const image=figure.querySelector('img');if(!image)return;
 const width=Number(image.getAttribute('width'))||image.naturalWidth,height=Number(image.getAttribute('height'))||image.naturalHeight;
 if(width>0&&height>0)applyNumber(figure,'picture','ar',Math.round(width/height*100));
}
// Every rule a gallery's numbers need, for the site's stylesheet.
export function galleryValueRules(gallery){
 const rules=new Set();
 for(const node of [gallery,...gallery.children])for(const token of node.classList){const rule=galleryValueRule(token);if(rule)rules.add(rule);}
 return [...rules];
}

// A collage arranged for the author: each picture's place, width, turn and layer.
export const collageArrangements=['scatter','overlap','pile','fan','tidy'];
export function arrangeCollage(gallery,kind){
 const items=[...gallery.children].filter(node=>node.matches('figure')),n=items.length;if(!n)return;
 // A picture's height as a share of the collage follows from its width, its own shape and the collage's shape.
 const box={landscape:4/3,square:1,wide:16/9,panorama:21/9,portrait:3/4,tall:9/16}[readGalleryLook(gallery.className).box]??4/3;
 const shape=figure=>{const image=figure.querySelector('img'),width=Number(image?.getAttribute('width'))||image?.naturalWidth,height=Number(image?.getAttribute('height'))||image?.naturalHeight;return width>0&&height>0?width/height:1;};
 // Frames and captions add about a fifth to a picture's height.
 const tallest=(figure,share)=>Math.max(8,Math.floor(share*shape(figure)/box/1.2));
 // A fixed sequence instead of random numbers, so an arrangement can be chosen again with the same result.
 const wobble=i=>[-7,5,-3,8,-5,3,-8,6,-2,4][i%10];
 items.forEach((figure,i)=>{
  let x,y,w,r,z=i+1;
  if(kind==='overlap'){w=Math.max(18,Math.min(40,Math.round(130/n)));x=Math.round(i*(100-w)/Math.max(1,n-1));y=i%2?22:8;r=wobble(i)/2;}
  else if(kind==='pile'){w=44;x=28+wobble(i);y=12+wobble(i+3);r=wobble(i)*2;}
  else if(kind==='fan'){w=34;x=33+Math.round((i-(n-1)/2)*Math.min(12,60/n));y=18+Math.abs(Math.round((i-(n-1)/2)*3));r=Math.round((i-(n-1)/2)*Math.min(12,70/n));}
  else if(kind==='tidy'){const columns=Math.ceil(Math.sqrt(n)),rows=Math.ceil(n/columns);w=Math.floor(96/columns)-2;x=2+(i%columns)*(w+2);y=2+Math.floor(i/columns)*Math.floor(96/rows);r=0;}
  else{const columns=Math.ceil(Math.sqrt(n*1.4)),rows=Math.ceil(n/columns),cell=100/columns;w=Math.min(42,Math.round(cell*1.25));x=Math.round((i%columns)*cell+wobble(i)/2);y=Math.round(Math.floor(i/columns)*(100/rows)*0.8+wobble(i+2));r=wobble(i);}
  w=Math.min(w,tallest(figure,kind==='tidy'?Math.floor(92/Math.ceil(n/Math.ceil(Math.sqrt(n)))):kind==='overlap'?70:62));
  const height=w*box/shape(figure)*1.2;x=Math.max(0,Math.min(100-w,x));y=Math.max(0,Math.min(Math.round(98-height),y));
  applyNumber(figure,'picture','x',x);applyNumber(figure,'picture','y',y);applyNumber(figure,'picture','w',w);applyNumber(figure,'picture','r',r);applyNumber(figure,'picture','z',z);
 });
}
const hasPlace=figure=>readNumber(figure,'picture','x')!==null;

const g='.site-gallery',gg='.site-gallery.site-gallery';
const ratios={square:'1',landscape:'4 / 3',portrait:'3 / 4',wide:'16 / 9',tall:'9 / 16',panorama:'21 / 9'};
const shapes={
 rounded:'inset(0 round 2rem)',circle:'circle(closest-side at 50% 50%)',ellipse:'ellipse(50% 50% at 50% 50%)',
 hexagon:'polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)',octagon:'polygon(30% 0,70% 0,100% 30%,100% 70%,70% 100%,30% 100%,0 70%,0 30%)',
 diamond:'polygon(50% 0,100% 50%,50% 100%,0 50%)',arch:'inset(0 round 50% 50% 0 0)',leaf:'inset(0 round 50% 0)',
 blob:'inset(0 round 60% 40% 30% 70% / 60% 30% 70% 40%)',star:'polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)'
};
const filters={none:'brightness(1)',grey:'grayscale(1)',sepia:'sepia(.85)',vintage:'sepia(.4) contrast(1.1) saturate(.85) brightness(1.04)',faded:'saturate(.55) contrast(.85) brightness(1.1)',
 vivid:'saturate(1.6) contrast(1.06)',contrast:'contrast(1.4) saturate(1.1)',noir:'grayscale(1) contrast(1.45) brightness(.9)',warm:'sepia(.3) saturate(1.35) brightness(1.03)',
 cool:'saturate(.9) hue-rotate(12deg) brightness(1.04)',dark:'brightness(.78) contrast(1.1)',bright:'brightness(1.15) saturate(1.05)',dreamy:'brightness(1.08) saturate(1.2) blur(.6px)',tint:'grayscale(1) contrast(1.1)'};
// A picture's own framing (website-image-frame.js) still wins over the gallery's shape.
const ownFrame=':not(.wi-ratio-square,.wi-ratio-landscape,.wi-ratio-portrait,.wi-ratio-wide)';
// Layouts that size pictures themselves; the tile shape does not apply to them.
const sizedLayouts='.gallery-layout-masonry,.gallery-layout-justified,.gallery-layout-mosaic,.gallery-layout-spotlight';
const tileLayouts=':where(.gallery-layout-mosaic,.gallery-layout-featured,:not([class*="gallery-layout-"]))';
const hidden='position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
export const galleryLookCSS='\n'+[
 g+'{--gallery-gap:1rem;gap:var(--gallery-gap);--gallery-min:15rem;--gallery-row:var(--gallery-row-set,14rem);--gallery-stage:var(--gallery-row-set,min(70vh,36rem));--gallery-scale:1}',
 g+'.gallery-columns-1{--gallery-columns:1}'+g+'.gallery-columns-2{--gallery-columns:2}'+g+'.gallery-columns-3{--gallery-columns:3}'+g+'.gallery-columns-4{--gallery-columns:4}'+g+'.gallery-columns-5{--gallery-columns:5}'+g+'.gallery-columns-6{--gallery-columns:6}',
 // The viewer's own stylesheet (public-gallery.css) is linked after the site's and sets the columns of the
 // classic grid; the rules below that change the columns name the gallery twice to stay ahead of it.
 gg+'.gallery-columns-5{grid-template-columns:repeat(5,minmax(0,1fr))}'+gg+'.gallery-columns-6{grid-template-columns:repeat(6,minmax(0,1fr))}',
 // Picture size: the smallest width of a picture when as many columns as fit are shown, and the height of rows.
 g+'.gallery-size-small{--gallery-min:10rem;--gallery-row:var(--gallery-row-set,10rem)}'+g+'.gallery-size-large{--gallery-min:22rem;--gallery-row:var(--gallery-row-set,20rem)}',
 gg+'.gallery-columns-auto{grid-template-columns:repeat(auto-fill,minmax(min(var(--gallery-min),100%),var(--gallery-max,1fr)))}'+g+'.gallery-layout-masonry.gallery-columns-auto{columns:var(--gallery-min)}'+g+'.gallery-layout-strip.gallery-columns-auto{grid-auto-columns:var(--gallery-min)}',
 // A largest picture width, and a width for the whole gallery, placed at the start, middle or end.
 g+'{--gallery-justify:center}'+g+'.gallery-align-start{--gallery-justify:start}'+g+'.gallery-align-end{--gallery-justify:end}',
 g+'[class*="gallery-max-"]{justify-content:var(--gallery-justify)}'+g+'[class*="gallery-max-"]>figure{max-inline-size:var(--gallery-max);inline-size:100%;justify-self:var(--gallery-justify);margin-inline:auto}',
 g+'.gallery-align-start[class*="gallery-max-"]>figure{margin-inline:0 auto}'+g+'.gallery-align-end[class*="gallery-max-"]>figure{margin-inline:auto 0}',
 g+'[class*="gallery-width-"]{max-inline-size:var(--gallery-width);margin-inline:auto}'+g+'.gallery-align-start[class*="gallery-width-"]{margin-inline:0 auto}'+g+'.gallery-align-end[class*="gallery-width-"]{margin-inline:auto 0}',
 g+'.gallery-gap-none{--gallery-gap:0}'+g+'.gallery-gap-small{--gallery-gap:.5rem}'+g+'.gallery-gap-large{--gallery-gap:2rem}',
 g+'>figure{position:relative;rotate:var(--gp-r,0deg)}'+g+'>figure>a{display:block;overflow:hidden;position:relative}'+g+' img{display:block}',
 g+'{--gallery-radius:0}'+g+'.gallery-corners-rounded{--gallery-radius:var(--corner-radius,.5rem)}'+g+'.gallery-corners-round{--gallery-radius:1.25rem}'+g+'>figure,'+g+'>figure>a,'+g+' img{border-radius:var(--gallery-radius)}',
 ...Object.entries(ratios).map(([key,ratio])=>g+'.gallery-shape-'+key+':not('+sizedLayouts+') img'+ownFrame+'{width:100%;height:auto;aspect-ratio:'+ratio+';object-fit:cover;object-position:var(--wi-x,50%) var(--wi-y,50%)}'),
 // Outlines: each picture cut to a shape, and the whole gallery cut to one.
 g+' img{clip-path:var(--gallery-mask,none);filter:var(--gallery-filter,brightness(1))}',
 ...Object.entries(shapes).filter(([key])=>key!=='rounded').map(([key,shape])=>g+'.gallery-mask-'+key+','+g+'>figure.gp-mask-'+key+'{--gallery-mask:'+shape+'}'),
 g+'>figure.gp-mask-none{--gallery-mask:none}',
 ...Object.entries(shapes).map(([key,shape])=>g+'.gallery-outline-'+key+'{clip-path:'+shape+'}'),
 // Colour treatments, for the whole gallery or one picture.
 ...Object.entries(filters).map(([key,filter])=>g+'.gallery-filter-'+key+','+g+'>figure.gp-filter-'+key+'{--gallery-filter:'+filter+'}'),
 g+'.gallery-filter-tint>figure:not([class*="gp-filter-"])>a::after,'+g+'>figure.gp-filter-tint>a::after{content:"";position:absolute;inset:0;background:var(--accent,#2a6f97);mix-blend-mode:color;pointer-events:none;clip-path:var(--gallery-mask,none)}',
 // Frames around each picture.
 g+'.gallery-frame-line img{outline:1px solid color-mix(in srgb,currentColor 25%,transparent);outline-offset:-1px}',
 g+'.gallery-frame-shadow>figure>a{box-shadow:0 .35rem 1rem rgb(0 0 0 / .16)}'+g+'.gallery-frame-deep>figure>a{box-shadow:0 1.1rem 2.4rem rgb(0 0 0 / .32)}',
 g+'.gallery-frame-mat>figure{padding:.75rem;background:var(--page-surface,#fff);box-shadow:0 1px 4px rgb(0 0 0 / .18)}',
 g+'.gallery-frame-polaroid>figure{padding:.6rem .6rem 2.4rem;background:#fff;color:#222;box-shadow:0 .3rem 1rem rgb(0 0 0 / .22)}'+g+'.gallery-frame-polaroid>figure:has(>figcaption){padding-block-end:.6rem}'+g+'.gallery-frame-polaroid>figure>figcaption{text-align:center;padding-block:.55rem .15rem}',
 // Masonry: pictures keep their own shape and stack in columns like bricks.
 g+'.gallery-layout-masonry{display:block;columns:var(--gallery-columns,3);column-gap:var(--gallery-gap)}'+g+'.gallery-layout-masonry>figure{break-inside:avoid;margin:0 0 var(--gallery-gap)}'+g+'.gallery-layout-masonry img{width:100%;height:auto}',
 // Even rows: every row fills the width, each picture keeping its own shape.
 g+'.gallery-layout-justified{display:flex;flex-wrap:wrap}'+g+'.gallery-layout-justified>figure{flex:calc(var(--gp-ar,1.5) * 100) 1 calc(var(--gp-ar,1.5) * var(--gallery-row) * var(--gallery-scale));min-width:0;margin:0}',
 g+'.gallery-layout-justified img{width:100%;height:auto;aspect-ratio:var(--gp-ar,1.5);object-fit:cover;object-position:var(--wi-x,50%) var(--wi-y,50%)}'+g+'.gallery-layout-justified::after{content:"";flex:999 1 0}',
 // Mosaic: tiles of different sizes fill the rows without holes; a size for the gallery makes them fill it.
 g+'.gallery-layout-mosaic{grid-auto-rows:var(--gallery-row);grid-auto-flow:dense}'+g+'.gallery-layout-mosaic>figure{display:flex;flex-direction:column;min-height:0;margin:0}'+g+'.gallery-layout-mosaic>figure>a{flex:1;min-height:0}',
 g+'.gallery-layout-mosaic>figure img{width:100%;height:100%;object-fit:cover;object-position:var(--wi-x,50%) var(--wi-y,50%)}',
 g+'.gallery-layout-mosaic:where(.gallery-pattern-bento,:not([class*="gallery-pattern-"]))>figure:where(:nth-child(6n+1)){grid-column:span 2;grid-row:span 2}'+g+'.gallery-layout-mosaic:where(.gallery-pattern-bento,:not([class*="gallery-pattern-"]))>figure:where(:nth-child(6n+4)){grid-column:span 2}',
 g+'.gallery-layout-mosaic:where(.gallery-pattern-quilt)>figure:where(:nth-child(5n+1)){grid-row:span 2}'+g+'.gallery-layout-mosaic:where(.gallery-pattern-quilt)>figure:where(:nth-child(5n+3)){grid-column:span 2}'+g+'.gallery-layout-mosaic:where(.gallery-pattern-quilt)>figure:where(:nth-child(10n+7)){grid-column:span 2;grid-row:span 2}',
 g+'.gallery-layout-mosaic:where(.gallery-pattern-tall)>figure:where(:nth-child(3n+1)){grid-row:span 2}'+g+'.gallery-layout-mosaic:where(.gallery-pattern-wide)>figure:where(:nth-child(4n+1),:nth-child(4n+4)){grid-column:span 2}',
 // Featured: the first picture takes a double-size tile.
 g+'.gallery-layout-featured{grid-auto-flow:dense}'+g+'.gallery-layout-featured>figure:where(:first-child){grid-column:span 2;grid-row:span 2}'+g+'.gallery-layout-featured>figure:first-child>a,'+g+'.gallery-layout-featured>figure:first-child img{height:100%}'+g+'.gallery-layout-featured>figure:first-child img{aspect-ratio:auto;object-fit:cover}',
 // A picture's own tile size in a grid, featured or mosaic gallery.
 g+tileLayouts+'>figure.gp-tile-normal{grid-column:auto;grid-row:auto}'+g+tileLayouts+'>figure.gp-tile-wide{grid-column:span 2;grid-row:auto}'+g+tileLayouts+'>figure.gp-tile-tall{grid-column:auto;grid-row:span 2}'+g+tileLayouts+'>figure.gp-tile-big{grid-column:span 2;grid-row:span 2}'+g+tileLayouts+'>figure.gp-tile-hero{grid-column:1 / -1;grid-row:span 2}',
 g+tileLayouts+'>figure:is(.gp-tile-tall,.gp-tile-big,.gp-tile-hero)>a,'+g+tileLayouts+'>figure:is(.gp-tile-tall,.gp-tile-big,.gp-tile-hero) img{height:100%}'+g+tileLayouts+'>figure:is(.gp-tile-tall,.gp-tile-big,.gp-tile-hero) img{aspect-ratio:auto;object-fit:cover}',
 // Spotlight: one picture shown large above small ones; choosing a small one shows it large.
 gg+'.gallery-layout-spotlight{grid-template-columns:repeat(auto-fill,minmax(min(calc(var(--gallery-min) * .45),100%),1fr))}'+g+'.gallery-layout-spotlight>figure img{width:100%;height:auto;aspect-ratio:1;object-fit:cover;object-position:var(--wi-x,50%) var(--wi-y,50%)}',
 g+'.gallery-layout-spotlight>figure>figcaption{'+hidden+'}',
 g+'.gallery-layout-spotlight>figure.gallery-current,'+g+'.gallery-layout-spotlight:not(:has(>figure.gallery-current))>figure:first-child{grid-column:1 / -1;order:-1}',
 g+'.gallery-layout-spotlight>figure.gallery-current img,'+g+'.gallery-layout-spotlight:not(:has(>figure.gallery-current))>figure:first-child img{aspect-ratio:auto;height:var(--gallery-stage);object-fit:contain;background:color-mix(in srgb,currentColor 6%,transparent)}',
 g+'.gallery-layout-spotlight>figure.gallery-current>figcaption,'+g+'.gallery-layout-spotlight:not(:has(>figure.gallery-current))>figure:first-child>figcaption{position:static;inline-size:auto;block-size:auto;overflow:visible;clip-path:none;white-space:normal}',
 // Carousel: one or more slides at a time, moved with arrows, dots or by itself.
 gg+'.gallery-layout-carousel{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:calc((100% - (var(--gallery-columns,1) - 1) * var(--gallery-gap)) / var(--gallery-columns,1));overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;scroll-behavior:smooth;scrollbar-width:thin;align-items:center}',
 g+'.gallery-layout-carousel>figure{scroll-snap-align:start;margin:0}'+g+'.gallery-layout-carousel.gallery-columns-auto{grid-auto-columns:var(--gallery-min)}'+g+'.gallery-layout-carousel.gallery-shape-original img{width:100%;height:var(--gallery-stage);object-fit:contain}',
 // Film strip: one row that scrolls sideways, each picture snapping into place.
 gg+'.gallery-layout-strip{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:max(12rem,calc((100% - (var(--gallery-columns,3) - 1) * var(--gallery-gap)) / var(--gallery-columns,3)));overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;padding-block-end:.5rem}'+g+'.gallery-layout-strip>figure{scroll-snap-align:start}',
 // Collage: pictures placed freely in a frame of a chosen shape, each with its own place, width, turn and layer.
 g+'{--gallery-box:4 / 3}'+g+'.gallery-box-square{--gallery-box:1}'+g+'.gallery-box-wide{--gallery-box:16 / 9}'+g+'.gallery-box-panorama{--gallery-box:21 / 9}'+g+'.gallery-box-portrait{--gallery-box:3 / 4}'+g+'.gallery-box-tall{--gallery-box:9 / 16}',
 g+'.gallery-layout-collage{display:block;position:relative;aspect-ratio:var(--gallery-box);margin-block:1.5rem}'+g+'.gallery-layout-collage>figure{position:absolute;inset-inline-start:var(--gp-x,0%);inset-block-start:var(--gp-y,0%);inline-size:var(--gp-w,32%);z-index:var(--gp-z,auto);margin:0}'+g+'.gallery-layout-collage img{width:100%;height:auto}',
 g+'.gallery-layout-mosaic[class*="gallery-box-"]{aspect-ratio:var(--gallery-box);grid-auto-rows:1fr;overflow:hidden}',
 // Captions over the picture, always or when it is pointed at (always on touch screens), or kept for screen readers only.
 g+':is(.gallery-captions-overlay,.gallery-captions-hover)>figure>figcaption{position:absolute;inset:auto 0 0;margin:0;padding:1.5rem .75rem .6rem;color:#fff;background:linear-gradient(transparent,rgb(0 0 0 / .7));pointer-events:none;border-end-start-radius:var(--gallery-radius);border-end-end-radius:var(--gallery-radius)}',
 g+'.gallery-captions-hidden>figure>figcaption{'+hidden+'}',
 '@media(hover:hover){'+g+'.gallery-captions-hover>figure>figcaption{opacity:0;transition:opacity .25s}'+g+'.gallery-captions-hover>figure:is(:hover,:focus-within)>figcaption{opacity:1}}',
 // Effects when a picture is pointed at, only for visitors who have not asked for less motion.
 '@media(hover:hover) and (prefers-reduced-motion:no-preference){'+
  g+'.gallery-hover-zoom img{transition:transform .45s ease}'+g+'.gallery-hover-zoom>figure:is(:hover,:focus-within) img{transform:scale(1.06)}'+
  g+'.gallery-hover-lift>figure{transition:transform .25s ease,box-shadow .25s ease}'+g+'.gallery-hover-lift>figure:is(:hover,:focus-within){transform:translateY(-4px);box-shadow:0 .75rem 1.5rem rgb(0 0 0 / .18)}'+
  g+'.gallery-hover-tilt>figure{transition:transform .35s ease}'+g+'.gallery-hover-tilt>figure:is(:hover,:focus-within){transform:perspective(50rem) rotateX(5deg) rotateY(-6deg) scale(1.02)}'+
  g+'.gallery-hover-pop>figure{transition:transform .25s ease,box-shadow .25s ease}'+g+'.gallery-hover-pop>figure:is(:hover,:focus-within){transform:scale(1.08);z-index:50;box-shadow:0 1rem 2rem rgb(0 0 0 / .3)}}',
 '@media(hover:hover){'+g+'.gallery-hover-colour img{filter:grayscale(1);transition:filter .45s ease}'+g+'.gallery-hover-colour>figure:is(:hover,:focus-within) img{filter:var(--gallery-filter,brightness(1))}'+
  g+'.gallery-hover-brighten img{transition:filter .35s ease}'+g+'.gallery-hover-brighten>figure:is(:hover,:focus-within) img{filter:var(--gallery-filter,brightness(1)) brightness(1.18)}'+
  g+'.gallery-hover-focus>figure{transition:opacity .3s ease,filter .3s ease}'+g+'.gallery-hover-focus:has(>figure:is(:hover,:focus-within))>figure:not(:hover,:focus-within){opacity:.4;filter:grayscale(.7)}}',
 // Pictures appear as the visitor scrolls to them, where the browser can tie motion to scrolling.
 '@media(prefers-reduced-motion:no-preference){@supports (animation-timeline:view()){'+
  [['fade','opacity:0'],['rise','opacity:0;translate:0 2.5rem'],['zoom','opacity:0;scale:.82'],['slide','opacity:0;translate:-3rem 0'],['turn','opacity:0;rotate:-12deg;scale:.9']].map(([key,from])=>
   g+'.gallery-reveal-'+key+'>figure{animation:gallery-reveal-'+key+' linear both;animation-timeline:view();animation-range:entry 0% entry 70%}@keyframes gallery-reveal-'+key+'{from{'+from+'}}').join('')+'}}',
 // Small screens: fewer columns; large tiles shrink; strips and carousels keep scrolling; rows are lower.
 '@media(max-width:600px){'+g+'{--gallery-scale:.6}'+g+'.gallery-layout-masonry{columns:2}'+g+'.gallery-layout-featured>figure:first-child{grid-column:auto;grid-row:auto}'+gg+'.gallery-layout-strip{grid-template-columns:none;grid-auto-columns:80%}'+
  gg+'.gallery-layout-mosaic{grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:calc(var(--gallery-row) * .7)}'+gg+'.gallery-layout-carousel{grid-template-columns:none;grid-auto-columns:100%}}'
].join('')+'\n';

// The gallery's columns: a number, or "auto" for as many as the picture size allows.
export const galleryColumnChoices=['1','2','3','4','5','6','auto'];
export const readGalleryColumns=classes=>/(?:^|\s)gallery-columns-([1-6]|auto)(?:\s|$)/.exec(classes)?.[1]??'3';
export function applyGalleryColumns(node,value){
 if(!galleryColumnChoices.includes(value))return;
 node.classList.remove(...[...node.classList].filter(token=>/^gallery-columns-/.test(token)));node.classList.add('gallery-columns-'+value);
}
// Which choices matter for a layout, so a panel shows only those that change something.
export function galleryLookApplies(part,layout){
 if(part==='pattern')return layout==='mosaic';
 if(part==='box')return layout==='collage'||layout==='mosaic';
 if(part==='shape')return !['masonry','justified','mosaic','spotlight'].includes(layout);
 return true;
}
export function galleryNumberApplies(name,layout){
 if(name==='row')return ['justified','mosaic','spotlight','carousel'].includes(layout);
 if(name==='min')return layout!=='collage';
 if(name==='max')return !['collage','carousel','spotlight'].includes(layout);
 return true;
}
// Every choice of a gallery's look with its label, for any control that offers them.
export function galleryLookFields(t){
 return {
  preset:{label:t('galleryStyle'),custom:t('galleryStyleCustom'),options:Object.keys(galleryPresets).map(key=>[key,t('galleryPreset_'+key)])},
  parts:Object.entries(galleryLookOptions).map(([part,values])=>({part,label:t('galleryLook_'+part),options:values.map(value=>[value,t('galleryLook_'+part+'_'+value)])})),
  columns:{label:t('columns'),options:galleryColumnChoices.map(value=>[value,value==='auto'?t('galleryColumnsAuto'):value])},
  numbers:Object.entries(galleryNumbers).map(([name,spec])=>({name,...spec,label:t('galleryNumber_'+name),help:t('galleryNumberHelp_'+name)})),
  pictureNumbers:Object.entries(pictureNumbers).filter(([name])=>name!=='ar').map(([name,spec])=>({name,...spec,label:t('pictureNumber_'+name)})),
  picture:Object.entries(pictureOptions).map(([name,values])=>({name,label:t('picture_'+name),options:values.map(value=>[value,value==='gallery'?t('pictureFromGallery'):t(name==='tile'?'pictureTile_'+value:'galleryLook_'+name+'_'+value)])})),
  arrangements:collageArrangements.map(key=>[key,t('collageArrange_'+key)])
 };
}
export {hasPlace as collageHasPlace};

// What a click on a picture does, how the viewer shows the pictures, and how a carousel moves.
// The first value of each is the default, kept without an attribute.
export const galleryClickChoices=['viewer','picture','none'];
export const galleryViewerChoices=['steps','slideshow'];
export const galleryViewerOptions={backdrop:['dark','light','page','blur'],transition:['none','fade','slide','zoom'],thumbnails:['off','on'],interval:['5','3','8','12'],download:['off','on'],loop:['off','on'],size:['window','full']};
export const galleryCarouselOptions={play:['off','3','5','8','12'],dots:['on','off']};
// The classes and attributes a gallery's look may use, for galleries whose markup the service writes.
export function galleryClassAllowed(token){
 const match=lookPattern.exec(token);if(match)return galleryLookOptions[match[1]].includes(match[2]);
 if(/^gallery-columns-(?:[1-6]|auto)$/.test(token))return true;
 return token.startsWith('gallery-')&&galleryValueRule(token)!==null;
}
export function pictureClassAllowed(token){
 const match=/^gp-(filter|mask|tile)-([a-z]+)$/.exec(token);if(match)return pictureOptions[match[1]].includes(match[2])&&match[2]!==pictureOptions[match[1]][0];
 return token.startsWith('gp-')&&galleryValueRule(token)!==null;
}
export function galleryAttributeAllowed(name,value){
 if(name==='data-gallery-click')return galleryClickChoices.slice(1).includes(value);
 if(name==='data-gallery-viewer')return galleryViewerChoices.slice(1).includes(value);
 const match=/^data-(viewer|carousel)-([a-z]+)$/.exec(name);if(!match)return false;
 const choices=(match[1]==='viewer'?galleryViewerOptions:galleryCarouselOptions)[match[2]];
 return Boolean(choices)&&choices.slice(1).includes(value);
}
