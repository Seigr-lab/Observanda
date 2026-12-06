// How many items of a record header collection one reading window holds.
// Galleries show reduced copies, so attachments page in larger windows.
export const RECORD_GALLERY_WINDOW=24;
// A record type's fields read as one part of the record, so most records show all their fields
// at once. A text value holds at most 10 000 characters, so a window stays about the size of a
// window of sections. The service's window (src/record-template-document.js) is the same size.
export const RECORD_FIELD_WINDOW=32;
export const headerWindowSize=name=>name==='attachments'?RECORD_GALLERY_WINDOW:name==='fields'?RECORD_FIELD_WINDOW:4;
// How many sections of a record one reading window holds: most records show whole.
// The service's window (src/record-content.js) is the same size.
export const RECORD_SECTION_WINDOW=12;
