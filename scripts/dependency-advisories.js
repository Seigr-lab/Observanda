// Advisories accepted one by one, each with the reason it cannot reach Observanda's users and the
// condition under which it stops applying. Anything else, any other version, or the same package
// shipped inside the application, still stops packaging.
// None is accepted now. GHSA-rwwr-mcmf-whxp (plist) was accepted until its advisory was narrowed on
// 2026-12-23 to plist 5.0.0, which no package here uses.
// An entry is {advisory:'GHSA-…',package,versions:[exact versions],reason}, with the condition under
// which it is removed written beside it.
export const acceptedAdvisories=Object.freeze([]);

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
