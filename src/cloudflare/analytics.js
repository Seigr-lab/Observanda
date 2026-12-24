// Visitors of a website as Cloudflare Web Analytics counts them: cookie-free page views and visits
// per page, where visitors came from, their countries and the Core Web Vitals of each page. It is
// read from Cloudflare's GraphQL analytics (permission Account Analytics Read) for the last 7 or
// 30 days, which every plan keeps. Nothing is stored: the answer is kept in memory for a short
// while only (connection.js), and nothing is sent anywhere else.
import {AppError} from '../errors.js';
import {validAccountId,validSiteTag} from './client.js';

export const VISITOR_DAYS=Object.freeze([7,30]);
const PAGE_ROWS=200,TOP_ROWS=10;
const count=value=>Number.isSafeInteger(value)&&value>=0?value:0;
const text=(value,limit=2000)=>typeof value==='string'?value.slice(0,limit):'';
// The window as Cloudflare's filter expects it, built only from checked values.
function window(days,now){
 const until=new Date(now),since=new Date(until.getTime()-days*86400000);
 return {since:since.toISOString().replace(/\.\d{3}Z$/,'Z'),until:until.toISOString().replace(/\.\d{3}Z$/,'Z')};
}
function filter(siteTag,{since,until}){return '{AND:[{datetime_geq:'+JSON.stringify(since)+'},{datetime_leq:'+JSON.stringify(until)+'},{siteTag:'+JSON.stringify(siteTag)+'}]}';}
export function visitorsQuery(accountTag,siteTag,days,now=Date.now()){
 const range=window(days,now),where=filter(siteTag,range),group=(alias,limit,dimension)=>alias+':rumPageloadEventsAdaptiveGroups(filter:'+where+',limit:'+limit+',orderBy:[count_DESC]){count sum{visits}'+(dimension?' dimensions{'+dimension+'}':'')+'}';
 return {range,query:'{viewer{accounts(filter:{accountTag:'+JSON.stringify(accountTag)+'}){'+group('total',1,'')+' '+group('paths',PAGE_ROWS,'requestPath')+' '+group('referrers',TOP_ROWS,'refererHost')+' '+group('countries',TOP_ROWS,'countryName')+'}}}'};
}
export function vitalsQuery(accountTag,siteTag,days,now=Date.now()){
 const range=window(days,now);
 return '{viewer{accounts(filter:{accountTag:'+JSON.stringify(accountTag)+'}){vitals:rumWebVitalsEventsAdaptiveGroups(filter:'+filter(siteTag,range)+',limit:'+PAGE_ROWS+',orderBy:[count_DESC]){count dimensions{requestPath} quantiles{largestContentfulPaintP75 interactionToNextPaintP75 cumulativeLayoutShiftP75}}}}}';
}
const rows=(value,dimension)=>(Array.isArray(value)?value:[]).map(row=>({key:text(row?.dimensions?.[dimension]),views:count(row?.count),visits:count(row?.sum?.visits)}));
const number=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
// Largest Contentful Paint and Interaction to Next Paint come in microseconds; they are given in
// milliseconds. Cumulative Layout Shift has no unit.
const vitalsOf=row=>({path:text(row?.dimensions?.requestPath),samples:count(row?.count),
 lcpMs:number(row?.quantiles?.largestContentfulPaintP75)===null?null:Math.round(row.quantiles.largestContentfulPaintP75/1000),
 inpMs:number(row?.quantiles?.interactionToNextPaintP75)===null?null:Math.round(row.quantiles.interactionToNextPaintP75/1000),
 cls:number(row?.quantiles?.cumulativeLayoutShiftP75)});

// The visitors of one Web Analytics site. Core Web Vitals are read on their own: a site without
// them still has its page views, and vitals says why they are missing.
export async function readVisitors(client,{accountTag,siteTag,days,signal,now=Date.now()}){
 if(!validAccountId(accountTag)||!validSiteTag(siteTag)||!VISITOR_DAYS.includes(days))throw new AppError('INVALID');
 const {range,query}=visitorsQuery(accountTag,siteTag,days,now);
 const account=(await client.graphql(query,{signal}))?.viewer?.accounts?.[0]??{};
 const total=rows(account.total,'')[0]??{views:0,visits:0};
 let vitals=null,vitalsError=null;
 try{vitals=(await client.graphql(vitalsQuery(accountTag,siteTag,days,now),{signal}))?.viewer?.accounts?.[0]?.vitals;vitals=(Array.isArray(vitals)?vitals:[]).map(vitalsOf);}
 catch(error){signal?.throwIfAborted();if(!(error instanceof AppError))throw error;vitalsError=error.code;vitals=null;}
 const byPath=new Map((vitals??[]).map(row=>[row.path,row]));
 return {days,since:range.since,until:range.until,views:total.views,visits:total.visits,
  pages:rows(account.paths,'requestPath').map(row=>({path:row.key,views:row.views,visits:row.visits,vitals:byPath.get(row.key)??null})),
  referrers:rows(account.referrers,'refererHost').map(row=>({host:row.key,views:row.views,visits:row.visits})),
  countries:rows(account.countries,'countryName').map(row=>({country:row.key,views:row.views,visits:row.visits})),
  vitalsError};
}
// A harmless read that needs Account Analytics Read.
export async function analyticsReadable(client,accountTag,{signal,now=Date.now()}={}){
 if(!validAccountId(accountTag))throw new AppError('INVALID');
 const {since,until}=window(1,now);
 await client.graphql('{viewer{accounts(filter:{accountTag:'+JSON.stringify(accountTag)+'}){rumPageloadEventsAdaptiveGroups(filter:{AND:[{datetime_geq:'+JSON.stringify(since)+'},{datetime_leq:'+JSON.stringify(until)+'}]},limit:1){count}}}}',{signal});
 return true;
}
