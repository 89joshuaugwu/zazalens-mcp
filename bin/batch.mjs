// Collect per-client outcomes without overwriting stale or invalid configurations.
export async function planBatch(targets,prepare) {
  const plans=[];
  for(const client of targets) {
    try {plans.push(await prepare(client));}
    catch(error) {plans.push({client,error:error.message||'Unable to inspect configuration.'});}
  }
  return plans;
}

export async function applyBatch(plans,save) {
  const results=[];
  for(const plan of plans) {
    if(plan.error) {results.push({client:plan.client,status:'skipped',reason:plan.error});continue;}
    if(!plan.changed) {results.push({client:plan.client,status:'unchanged',reason:plan.reason});continue;}
    try {await save(plan.filePath,plan.previous,plan.content);results.push({client:plan.client,status:'updated'});}
    catch(error) {results.push({client:plan.client,status:error.code==='ZAZA_CONFIG_CONFLICT'?'conflict':'failed',reason:error.message||'Unable to write configuration.'});}
  }
  return results;
}
