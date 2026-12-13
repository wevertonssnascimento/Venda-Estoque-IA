(() => {
  const nativeFetch=window.fetch.bind(window), account=String(window.accountId||'');
  if(!account)return;
  const cacheKey='veia-offline:'+account,queueKey='veia-offline-queue:'+account;
  const status=()=>document.getElementById('syncStatus');
  const read=(key,fallback=null)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
  const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}};
  let online=()=>navigator.onLine;
  function announce(message){const el=status();if(el)el.textContent=message}
  let cached=read(cacheKey);
  if(!online()&&cached)announce('Offline: usando a última cópia salva neste aparelho. Alterações ficarão pendentes até a conexão voltar.');
  window.fetch=async(input,init={})=>{
    const url=typeof input==='string'?input:input.url;
    if(!url.includes('/api/auth?action=inventory'))return nativeFetch(input,init);
    const isWrite=init.method?.toUpperCase()==='POST';
    if(!online()){
      if(!isWrite){if(cached)return new Response(JSON.stringify(cached),{status:200,headers:{'Content-Type':'application/json'}});throw Error('Sem conexão e ainda não há cópia local do estoque. Conecte-se uma vez e tente novamente.')}
      const body=JSON.parse(init.body||'{}');
      if(body.asset)throw Error('Arquivos de nota fiscal exigem conexão. A movimentação não foi registrada.');
      if(!cached||!body.state)throw Error('Não há cópia local para salvar offline. A movimentação não foi registrada.');
      const entry={baseRevision:cached.revision,state:body.state,updatedAt:new Date().toISOString()};
      if(!write(queueKey,entry)||!write(cacheKey,{revision:cached.revision,state:body.state}))throw Error('Não foi possível guardar as alterações offline. Libere espaço no aparelho.');cached={revision:cached.revision,state:body.state};
      announce('Offline: alterações salvas neste aparelho e aguardando sincronização.');
      return new Response(JSON.stringify({revision:cached.revision,state:body.state,offlinePending:true}),{status:200,headers:{'Content-Type':'application/json'}});
    }
    try{
      const response=await nativeFetch(input,init),result=await response.clone().json().catch(()=>null);
      if(response.ok&&result?.state){write(cacheKey,result);cached=result;if(isWrite)localStorage.removeItem(queueKey);if(status()&&navigator.onLine)announce('Estoque sincronizado.');return response}
      if(response.status===409&&isWrite)announce('Conflito de sincronização: há alterações de outro aparelho. As alterações offline continuam guardadas neste aparelho; atualize e reconcilie antes de continuar.');
      return response;
    }catch(error){
      if(!isWrite&&cached)return new Response(JSON.stringify(cached),{status:200,headers:{'Content-Type':'application/json'}});
      if(isWrite){const body=JSON.parse(init.body||'{}');if(body.asset)throw Error('Sem conexão. Arquivos da nota fiscal não foram enviados.');if(!cached||!body.state)throw error;const entry={baseRevision:cached.revision,state:body.state,updatedAt:new Date().toISOString()};if(!write(queueKey,entry)||!write(cacheKey,{revision:cached.revision,state:body.state}))throw Error('Não foi possível guardar as alterações offline.');cached={revision:cached.revision,state:body.state};announce('Sem conexão: alterações salvas neste aparelho e aguardando sincronização.');return new Response(JSON.stringify({revision:cached.revision,state:body.state,offlinePending:true}),{status:200,headers:{'Content-Type':'application/json'}})}
      throw error;
    }
  };
  async function sync(){
    if(!navigator.onLine)return;
    const pending=read(queueKey);if(!pending)return;
    try{
      const current=await nativeFetch('/api/auth?action=inventory',{cache:'no-store'});if(!current.ok)return;
      const server=await current.json();
      if(server.revision!==pending.baseRevision){announce('Conflito offline: o servidor mudou desde a última sincronização. Sua fila está guardada neste aparelho; crie um backup e atualize antes de reconciliar.');return}
      const response=await nativeFetch('/api/auth?action=inventory',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:server.revision,state:pending.state})});
      if(response.status===409){announce('Conflito offline: outro aparelho alterou o estoque. Sua fila permanece salva neste aparelho.');return}
      if(!response.ok){announce('Não foi possível sincronizar as alterações offline. A fila continua guardada neste aparelho.');return}
      const saved=await response.json();write(cacheKey,saved);localStorage.removeItem(queueKey);announce('Alterações offline sincronizadas com sucesso. Recarregue a tela para confirmar os dados atualizados.');
    }catch{announce('Sem conexão com o servidor. As alterações continuam guardadas neste aparelho.')}
  }
  window.addEventListener('online',sync);window.addEventListener('pageshow',sync);setInterval(sync,30000);
})();
