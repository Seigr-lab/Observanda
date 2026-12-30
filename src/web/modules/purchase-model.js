// Suppliers and purchases of the workspace inventory: the facts the app and the
// server both derive from a purchase. Amounts are exact decimal strings.
import {decimal,add,compare,multiply,negate} from './quantities.js';

export const CHARGE_KINDS=Object.freeze(['shipping','service','customs','other']);
export const PURCHASE_STATUSES=Object.freeze(['ordered','partly-received','received','cancelled']);
export const PURCHASE_LIMITS=Object.freeze({lines:500,charges:50});
const fraction=v=>(v.split('.')[1]??'').length;
// Prices, charges and quantities keep at most six decimals and a VAT rate two, so
// every amount derived from them stays exact.
export const purchaseQuantity=v=>decimal(v)&&!v.startsWith('-')&&fraction(v)<=6;
export const purchaseAmount=(v,{negative=false}={})=>decimal(v)&&(negative||!v.startsWith('-'))&&fraction(v)<=6;
export const vatRate=v=>decimal(v)&&!v.startsWith('-')&&fraction(v)<=2&&compare(v,'100')<=0;
export const currencyCode=v=>typeof v==='string'&&/^[A-Z]{3}$/.test(v);
export const supplierWebsite=v=>v===''||typeof v==='string'&&v.length<=2000&&/^https?:\/\/[^\s/?#]+[^\s]*$/i.test(v);

// Status follows the lines; only cancellation is chosen.
export function purchaseStatus(d){
 if(d.cancelled)return 'cancelled';
 const lines=d.lines??[];
 if(lines.length&&lines.every(line=>compare(line.received,line.quantity)>=0))return 'received';
 return lines.some(line=>compare(line.received,'0')>0)?'partly-received':'ordered';
}
export const purchaseReceived=d=>(d.lines??[]).some(line=>compare(line.received,'0')>0);
// Spending is counted as paid: prices without VAT have their VAT rate added.
export const grossFactor=d=>d.pricesIncludeVat||compare(d.vatRate,'0')===0?'1':add('1',multiply(d.vatRate,'0.01'));
export const lineAmount=(line,d,quantity=line.received)=>multiply(multiply(quantity,line.unitPrice),grossFactor(d));
export const chargeAmount=(charge,d)=>multiply(charge.amount,grossFactor(d));
export const remainingQuantity=line=>add(line.quantity,negate(line.received));

// Totals of a purchase as entered, for its own page: ordered and received, with charges.
export function purchaseTotals(d){
 let ordered='0',received='0',charges='0';
 for(const line of d.lines??[]){ordered=add(ordered,lineAmount(line,d,line.quantity));received=add(received,lineAmount(line,d));}
 for(const charge of d.charges??[])charges=add(charges,chargeAmount(charge,d));
 return {ordered,received,charges,total:add(ordered,charges)};
}
