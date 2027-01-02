// Colours of the surface view, read from the page so that drawing and controls agree.
export function surfaceTheme(root,onChange){
 const document=root.ownerDocument,view=document.defaultView,probe=document.createElement('span'),pixel=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
 probe.className='sv-probe';probe.setAttribute('aria-hidden','true');root.append(probe);
 const read=name=>{probe.style.color='var('+name+')';return view.getComputedStyle(probe).color;};
 function colors(){
  const surface=read('--sv-surface'),text=read('--sv-text');
  pixel.fillStyle='#fff';pixel.fillRect(0,0,1,1);pixel.fillStyle=surface;pixel.fillRect(0,0,1,1);const [r,g,b]=pixel.getImageData(0,0,1,1).data;
  return {surface,halo:surface,text,muted:read('--sv-muted'),border:read('--sv-border'),font:view.getComputedStyle(root).fontFamily||'sans-serif',dark:.2126*r+.7152*g+.0722*b<110};
 }
 const scheme=view.matchMedia('(prefers-color-scheme: dark)'),watcher=new view.MutationObserver(onChange);
 watcher.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','style','class']});scheme.addEventListener('change',onChange);
 return {colors,dispose(){watcher.disconnect();scheme.removeEventListener('change',onChange);probe.remove();}};
}
