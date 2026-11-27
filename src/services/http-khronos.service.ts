export async function fetchKhronosComTimeout(url:string,opcoes:RequestInit={},timeout=15000):Promise<Response> {
  let ultimo:unknown;
  for(let tentativa=0;tentativa<3;tentativa++) {
    try {
      const signal=opcoes.signal?AbortSignal.any([opcoes.signal,AbortSignal.timeout(timeout)]):AbortSignal.timeout(timeout);
      const resposta=await fetch(url,{...opcoes,signal});
      if(resposta.status<500 || tentativa===2)return resposta;
      await resposta.body?.cancel();
    } catch(error){ultimo=error;if(opcoes.signal?.aborted)throw error;}
    if(tentativa<2)await new Promise(resolve=>setTimeout(resolve,250*(tentativa+1)));
  }
  throw new Error('O Khronos não respondeu dentro do prazo após três tentativas.',{cause:ultimo});
}
