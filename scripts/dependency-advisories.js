// Advisories accepted one by one, each with the reason it cannot reach Observanda's users and the
// condition under which it stops applying. Anything else, any other version, or the same package
// shipped inside the application, still stops packaging.
export const acceptedAdvisories=Object.freeze([{
 advisory:'GHSA-rwwr-mcmf-whxp',
 package:'plist',
 versions:['3.1.0'],
 // Remove this entry once the packaging tools depend on plist 5.0.1 or later.
 reason:'The flaw is in plist\'s reader for binary property lists, which plist 3.1.0 does not contain. Only the packaging tools use plist, to read and write the macOS settings files a build makes itself; it is not part of the installed application, and no packaging tool release yet uses a fixed plist.'
}]);

const advisoryId=item=>/\/(GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4})$/.exec(item?.url??'')?.[1]??null;

// Decides whether an npm audit report may proceed: every advisory in it must be accepted above, for
// the exact versions in the lockfile, and every package it affects must be a build tool only.
export function remainingAdvisories(report,lock,accepted=acceptedAdvisories){
 const remaining=[],packages=lock?.packages??{};
 for(const [name,entry] of Object.entries(report?.vulnerabilities??{})){
  const installed=Object.entries(packages).filter(([location])=>location===`node_modules/${name}`||location.endsWith(`/node_modules/${name}`)).map(([,value])=>value);
  if(!installed.length||installed.some(value=>value.dev!==true)){remaining.push(name+': used by the application');continue;}
  for(const via of entry.via??[]){
   if(typeof via==='string')continue;
   const rule=accepted.find(item=>item.advisory===advisoryId(via)&&item.package===via.name);
   if(!rule||via.name!==name||!installed.every(value=>rule.versions.includes(value.version)))remaining.push(name+': '+(advisoryId(via)??via.title??'unknown advisory'));
  }
  // A package listed only through another one must lead to an advisory that is itself in the report.
  for(const via of entry.via??[])if(typeof via==='string'&&!report.vulnerabilities[via])remaining.push(name+': through '+via);
 }
 return remaining;
}
