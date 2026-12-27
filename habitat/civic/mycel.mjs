const origin = 'https://mycel.thefocus.ai';
export const model = 'qwen4-35b-a3b';
const guarantees = ['free-gpu', 'on-premise'];
const capabilities = ['chat', 'streaming', 'tool-calling'];

function fail(code) {
  throw Object.assign(new Error('Mycel chat unavailable'), { code });
}

// Pi owns the complete conversation, function calling and SSE. Only route
// this model through Gaia and never forward the SDK's credential headers.
export async function mycelFetch(proxyFetch, url, init, endUser = 'cornwall-dispatch') {
  if (!proxyFetch) fail('MYCEL_NO_PROXY');
  if (String(url) !== origin+'/v1/chat/completions' || init.method !== 'POST') fail('MYCEL_ENDPOINT');
  const body = JSON.parse(init.body);
  if (body.model !== model || body.stream !== true) fail('MYCEL_REQUEST');
  const timeout = AbortSignal.timeout(60000);
  const signal = init.signal ? AbortSignal.any([timeout,init.signal]) : timeout;
  async function request(path, payload) {
    const headers = {'X-Mycel-End-User':endUser};
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['X-Exchange-Require-Guarantee'] = guarantees.join(',');
      headers['X-Exchange-Require-Capability'] = capabilities.join(',');
    }
    const response = await proxyFetch(origin+path, {
      signal,headers,redirect:'error',
      ...(payload && {method:'POST',body:JSON.stringify(payload)}),
    }).catch(()=>fail('MYCEL_OFFLINE'));
    if (!response.ok) {
      await response.body?.cancel();
      fail('MYCEL_HTTP_'+response.status);
    }
    return response;
  }
  const buyer = await (await request('/api/introspect/models')).json();
  const catalog = await (await request('/v1/models')).json();
  const models = catalog.data?.filter(m => m.id === model);
  const offers = buyer.models?.filter(m => m.id === model);
  const entry = models?.[0], offer = offers?.[0];
  if (models?.length !== 1 || entry.status !== 'available' ||
      !capabilities.every(c => entry.capabilities?.includes(c)) ||
      !guarantees.every(g => entry.guarantees?.includes(g)) ||
      entry.pricing?.prompt !== 0 || entry.pricing?.completion !== 0 ||
      offers?.length !== 1 || offer.supplierId !== 'thor' ||
      offer.pricing?.retailPromptPerMillion !== 0 || offer.pricing?.retailCompletionPerMillion !== 0)
    fail('MYCEL_NO_FREE_THOR');

  return request('/v1/chat/completions',{...body,chat_template_kwargs:{enable_thinking:false}});
}

export function registerMycel(models, pi, completions, getProxy, endUser) {
  const baseUrl = origin+'/v1';
  const fetch = (url,init) => mycelFetch(getProxy(),url,init,endUser);
  const viaGaia = stream => (selected,context,options) => stream(selected,context,{
    ...options,fetch,maxRetries:0,cacheRetention:'none',temperature:0.1,
  });
  models.setProvider(pi.createProvider({
    id:'mycel',name:'Mycel',baseUrl,
    auth:{apiKey:{name:'Gaia proxy',resolve:async()=>({auth:{apiKey:'unused'}})}},
    models:[{
      provider:'mycel',id:model,name:'Thor · Qwen 4',api:'openai-completions',baseUrl,
      input:['text'],reasoning:false,contextWindow:262144,maxTokens:2048,
      cost:{input:0,output:0,cacheRead:0,cacheWrite:0},
      compat:{maxTokensField:'max_tokens',supportsStore:false,supportsDeveloperRole:false,
        supportsReasoningEffort:false,supportsStrictMode:false,supportsMidConvoSystemMessages:false},
    }],
    api:{stream:viaGaia(completions.stream),streamSimple:viaGaia(completions.streamSimple)},
  }));
}
