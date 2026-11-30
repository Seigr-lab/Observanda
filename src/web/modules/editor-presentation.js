import '../i18n/catalogues/moduleEditors.js';
import {t} from '../i18n/index.js';
import {locationName} from '../workspace-structure.js';
// Presentation only: shared models and saved identifiers remain language-neutral.
export const m=(key,values)=>t('moduleEditors',key,values);
export const ownerLabel=(book,id)=>id?(locationName(book,id)||m('removedLocation')):m('workspaceName',{name:book.title});
export const inventoryLocation=(book,id)=>id?(locationName(book,id)||m('removedLocation')):m('centralStock',{name:book.title});
const states={available:'statusAvailable',hold:'statusHold',retired:'statusRetired',draft:'statusDraft',reserved:'statusReserved',finished:'statusFinished',cancelled:'statusCancelled',active:'statusActive',consumed:'statusConsumed',released:'statusReleased',todo:'statusTodo',doing:'statusDoing',done:'statusDone',confirmed:'statusConfirmed'};
export const statusLabel=value=>states[value]?m(states[value]):value;
export const priorityLabel=value=>({low:'priorityLow',normal:'priorityNormal',high:'priorityHigh'}[value]?m({low:'priorityLow',normal:'priorityNormal',high:'priorityHigh'}[value]):value);
export const bookingKindLabel=value=>value==='work'?m('bookingWork'):value==='maintenance'?m('bookingMaintenance'):value;
