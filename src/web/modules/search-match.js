// A module item's search text is its data written as JSON (modules/view.js moduleSearch, stored as
// it is). A search matches the values only: field names such as "links", "kind" or "unit" are in
// every item and would make a search for "ink", "kind" or "unit" match all of them.
const values=(value,found)=>{
 if(typeof value==='string')found.push(value.toLowerCase());
 else if(typeof value==='number'||typeof value==='boolean')found.push(String(value));
 else if(Array.isArray(value))for(const item of value)values(item,found);
 else if(value&&typeof value==='object')for(const key of Object.keys(value))values(value[key],found);
 return found;
};
// The searchable values of an item's data, lower-cased.
export const searchValues=data=>values(data,[]);
// text: the stored search text; needle: the search, already lower-cased.
export function searchMatches(text,needle){
 if(!needle)return true;
 let data;try{data=JSON.parse(text);}catch{return text.includes(needle);}
 return searchValues(data).some(value=>value.includes(needle));
}
