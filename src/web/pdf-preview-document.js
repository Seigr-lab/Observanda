// How the app opens a PDF with PDF.js to show its pages: no evaluated code, no
// system or embedded font faces (glyphs are drawn as shapes) and no worker fetches.
// The PDF editor's page previews and the desktop's pictures of PDF pages for agents
// (desktop/view-capture.js) both open documents this way.
export const pdfPreviewDocumentOptions=Object.freeze({isEvalSupported:false,useSystemFonts:false,disableFontFace:true,useWasm:false,useWorkerFetch:false,isOffscreenCanvasSupported:false,maxImageSize:64*1024*1024,stopAtErrors:true});
