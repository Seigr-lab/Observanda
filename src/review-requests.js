// Reviews use the same authenticated command contract for each content owner.
import {Reviews} from './reviews.js';
import {AppError} from './errors.js';
export {reviewRequest} from './review-route-policy.js';
// `contacts` is the workspace store holding the person's verified contacts; `forward` opens another owner's store.
export async function executeReviewRequest(storage,device,operation,data,{contacts,forward,...options}={}){
 try{return await new Reviews(storage,device,{contacts:contacts??storage,forward}).run(operation,data,options);}
 catch(error){if(error instanceof AppError)throw error;throw new AppError('REVIEW_INVALID',[{field:error.message}]);}
}
