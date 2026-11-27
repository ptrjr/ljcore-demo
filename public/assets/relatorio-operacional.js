const escaparRelatorio = valor => String(valor ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dataRelatorio = valor => /^\d{4}-\d{2}-\d{2}$/.test(valor||"") ? valor.split("-").reverse().join("/") : valor||"";
const nomesResumoOperacional = { obrasUnicas:"Obras únicas",tentativas:"Tentativas no período", entregasRealizadas:"Entregas realizadas",entregasParciais:"Entregas parciais",entregasCompletas:"Entregas completas",
  entregasPendentes:"Entregas pendentes",montagensRealizadas:"Montagens realizadas",montagensParciais:"Montagens parciais",montagensPendentes:"Montagens pendentes",
  aguardandoNovaEntrega:"Obras aguardando nova entrega",aguardandoMontagem:"Obras aguardando montagem",obrasConcluidas:"Obras finalizadas",etapasCanceladas:"Etapas canceladas",entregasCanceladas:"Entregas canceladas",montagensCanceladas:"Montagens canceladas" };
async function consultarRelatorioOperacional(){
  const parametros=new URLSearchParams([...new FormData(document.getElementById("filtros-relatorio"))].filter(([,v])=>v));
  document.getElementById("erro-relatorio").textContent="";
  try{
    const resposta=await fetch(`/api/relatorios/operacional?${parametros}`),dados=await resposta.json();if(!resposta.ok)throw new Error(dados.erro);
    document.getElementById("resumo-relatorio").innerHTML=`<p class="criterio-relatorio">${escaparRelatorio(dados.criterioSituacao)}</p><h2>Resumo</h2><dl class="resumo-operacional">${Object.entries(dados.resumo).map(([k,v])=>`<div><dt>${escaparRelatorio(nomesResumoOperacional[k]||k)}</dt><dd>${escaparRelatorio(v)}</dd></div>`).join("")}</dl>`;
    document.getElementById("itens-relatorio").innerHTML=dados.itens.map(o=>`<article><header class="obra-relatorio-topo"><div><h2>${escaparRelatorio(o.cliente)}</h2><p>${escaparRelatorio(o.servico)}${o.obraId ? ` · Obra #${o.obraId}` : ''}</p></div><span class="fluxo-selo">${escaparRelatorio(o.situacaoGeral.replaceAll("_"," "))}</span></header><p>${escaparRelatorio(o.localizacao||'Localização não informada')}</p>
      ${o.etapas.map(e=>`<section class="etapa-relatorio"><h3>${e.tipoExecucao==="ENTREGA"?"Entrega":"Montagem / instalação"} · ESCALAÇÃO #${e.formacaoId} ${e.equipeExtra ? '<span class="fluxo-selo fluxo-azul">EQUIPE EXTRA</span>' : ''}</h3>
        <p class="situacao-etapa">${escaparRelatorio(e.situacaoExecucao.replaceAll('_',' '))} · ${escaparRelatorio(e.resultadoEtapa?.replaceAll('_',' ')|| (e.concluida?"Completa":"Pendente"))}</p>
        <dl class="dados-etapa"><div><dt>Período</dt><dd>${escaparRelatorio(dataRelatorio(e.dataInicio))} a ${escaparRelatorio(dataRelatorio(e.dataFim||e.dataFimPrevista))}</dd></div><div><dt>Veículo</dt><dd>${escaparRelatorio(e.veiculos|| (e.veiculoTerceirizado ? 'TERCEIRIZADO' : 'Sem veículo registrado'))}</dd></div>
        <div class="equipe-relatorio"><dt>Equipe</dt><dd>${escaparRelatorio(e.equipeDescricao||'INTEGRANTES NÃO REGISTRADOS NO HISTÓRICO')}</dd></div>
        ${e.entregaOrigemObraId ? `<div><dt>Entrega vinculada</dt><dd>Obra de entrega #${e.entregaOrigemObraId}</dd></div>` : ''}
        ${e.materialEntregue?`<div><dt>Material</dt><dd>${escaparRelatorio(e.materialEntregue)}</dd></div>`:""}${e.observacoes?`<div><dt>Observações da obra</dt><dd>${escaparRelatorio(e.observacoes)}</dd></div>`:""}${e.observacaoEtapa?`<div><dt>Resultado / observação</dt><dd>${escaparRelatorio(e.observacaoEtapa)}</dd></div>`:""}</dl></section>`).join("")||"<p>Ainda sem escalações.</p>"}</article>`).join("")||"<p>Nenhum resultado nos filtros selecionados.</p>";
  }catch(erro){document.getElementById("erro-relatorio").textContent=erro.message;document.getElementById("itens-relatorio").replaceChildren();document.getElementById("resumo-relatorio").replaceChildren();}
}
document.getElementById("filtros-relatorio").addEventListener("submit",evento=>{evento.preventDefault();consultarRelatorioOperacional();});
document.getElementById("imprimir-operacional").addEventListener("click",()=>window.print());
consultarRelatorioOperacional();
