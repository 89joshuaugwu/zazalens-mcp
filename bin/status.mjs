import {configPaths,getCurrentFile,prepareUninstall,prepareSetup,NPM_SPEC} from './config.mjs';

// Never run a command found in a user's config. Inspect only the entries the
// installer owns, and compare against the package's known launcher.
export async function checkClient(client,options={}) {
  try{
    const filePath=configPaths({...options,client})[client];
    if(!filePath)throw new Error('Unsupported client');
    const previous=await getCurrentFile(filePath);
    if(!previous.exists)return {client,status:'not-configured'};
    const undo=await prepareUninstall(client,options);
    if(!undo.changed)return {client,status:'not-configured'};
    const expected=await prepareSetup(client,{...options,source:'npm',replace:true});
    if(!expected.changed)return {client,status:'current',version:NPM_SPEC.split('@').at(-1)};
    // A local source checkout, older version, custom image access, or
    // user-supplied launch options may make the entry differ. Do not report
    // those as broken or leak their contents.
    return {client,status:'configured-review',reason:'Entry exists but differs from the default pinned npm setup; review its settings.'};
  }catch{return {client,status:'needs-review',reason:'Configuration could not be safely read or ownership could not be established.'};}
}
export async function checkClients(clients,options={}){
  const out=[];
  for(const client of clients)out.push(await checkClient(client,options));
  return out;
}
