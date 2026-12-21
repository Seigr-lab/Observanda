// The files a picture added in the editor is kept in: a photograph or graphic as PNG, a drawing as SVG.
const id='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
export const pictureFileName=new RegExp('^pictures/'+id+'\\.(?:png|svg)$');
// Every such name in a page or stylesheet.
export const pictureNamesIn=text=>Array.from(text.matchAll(new RegExp('pictures/'+id+'\\.(?:png|svg)','g')),match=>match[0]);
export const pictureTypes='image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml';
export const isPictureFile=file=>pictureTypes.split(',').includes(file?.type);
