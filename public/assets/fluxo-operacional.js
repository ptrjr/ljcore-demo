/* Extensão do fluxo operacional. Usa os seletores e a comunicação já existentes. */
const nomesFluxoOperacional = {
  PENDENTE_ENTREGA: "🚚 Entrega pendente", ENTREGA_EM_ANDAMENTO: "🚚 Entrega em andamento",
  ENTREGA_PARCIAL: "🚚 Entrega parcial — aguardando nova entrega", ENTREGA_CONCLUIDA: "🚚 Entrega concluída",
  PENDENTE_MONTAGEM: "🛠 Entrega concluída — aguardando montagem", MONTAGEM_EM_ANDAMENTO: "🛠 Montagem em andamento",
  MONTAGEM_PARCIAL: "🛠 Montagem parcial — aguardando reescalação", OBRA_CONCLUIDA: "✓ Obra finalizada", CANCELADA: "Obra cancelada",
};
function nomeSituacaoFluxo(obra) {
  return obra.fluxo?.tipoFluxo === "MONTAGEM_INSTALACAO" && obra.fluxo.situacaoGeral === "PENDENTE_MONTAGEM"
    ? "🛠 Montagem pendente" : nomesFluxoOperacional[obra.fluxo?.situacaoGeral] || "🛠 Montagem / instalação";
}
function corFluxoOperacional(situacao) {
  return situacao === "CANCELADA" ? "fluxo-vermelho" : situacao === "OBRA_CONCLUIDA" ? "fluxo-verde"
    : situacao?.includes("PARCIAL") ? "fluxo-azul" : situacao?.includes("ANDAMENTO") || situacao?.includes("PENDENTE") ? "fluxo-amarelo" : "";
}
function dadosPlanejamentoFluxo() {
  const editando = estado.editandoObraPlanejada;
  if (editando && !editando.fluxoGerenciado && editando.vinculos.length) return {};
  return { tipoFluxo: $("#obra-semana-fluxo").value, modalidadeEntregas: $("#obra-semana-entregas").value };
}
function filtrarEtapaPlanejamento(obra) {
  const filtro = $("#filtro-fluxo-obra").value;
  return !filtro || (filtro === "MONTAGENS_PENDENTES" ? ["PENDENTE_MONTAGEM","MONTAGEM_PARCIAL","MONTAGEM_EM_ANDAMENTO"].includes(obra.fluxo?.situacaoGeral)
    : filtro === "REESCALACOES" ? Boolean(obra.pendenciasReescalacao?.length) : obra.fluxo?.situacaoGeral === filtro);
}
function dadosExecucaoFormulario() {
  const entrega = $("#tipo-execucao").value === "ENTREGA";
  return { tipoExecucao: entrega ? "ENTREGA" : "MONTAGEM_INSTALACAO",
    modalidadeEntrega: entrega ? $("#modalidade-entrega").value : "PROPRIA",
    operadorEntrega: entrega ? $("#operador-entrega").value.trim() || null : null,
    ...(entrega && !$("#formacao-lider").value ? { liderId: null } : {}),
  };
}
function atualizarCamposExecucao() {
  const entrega = $("#tipo-execucao").value === "ENTREGA";
  $("#modalidade-entrega").disabled = !entrega;
  $("#operador-entrega").disabled = !entrega;
  $("#material-entregue").disabled = !entrega;
  atualizarControlesTerceirizados();
  const temProprios = (!$("#equipe-terceirizada").checked && $("#formacao-lider").value) || document.querySelector('[name="integrante"]:checked');
  const temVeiculo = document.querySelector('[name="veiculo-formacao"]:checked');
  $("#rastreamento-previsto").textContent = $("#veiculo-terceirizado").checked ? "Rastreamento não aplicável — veículo terceirizado"
    : !temVeiculo ? "Rastreamento não aplicável — sem veículo registrado"
    : !temProprios ? "Rastreamento não aplicável — equipe totalmente terceirizada ou sem integrantes próprios"
    : "Rastreamento aplicável aos integrantes próprios; confira o vínculo Khronos do veículo.";
}
function iniciarEtapaDaObra(obra, tipoExecucao) {
  limparFormulario();
  renderizarSeletores();
  $("#tipo-execucao").value = tipoExecucao;
  aplicarObraPlanejada($("#obra-primeira"), obra);
  // Escolha deliberada do gerente: a etapa não herda datas nem recursos anteriores.
  $("#data-inicio").value = "";
  $("#data-fim-prevista").value = "";
  atualizarCamposExecucao();
  abrirPainel("planejamento");
  $("#obra-primeira").scrollIntoView({ behavior: "smooth", block: "start" });
  $("#data-inicio").focus({ preventScroll: true });
}

(() => {
  const linhaAnterior = linhaPlanejamentoHtml;
  const obrasHtmlAnterior = listaObrasHtml;
  listaObrasHtml = function(item, mostrarConclusao = false) {
    return `<p class="fluxo-selo">${item.tipoExecucao === "ENTREGA" ? "🚚 ENTREGA" : "🛠 MONTAGEM/INSTALAÇÃO"}</p>${item.rastreamento ? `<p class="subtitulo">${escapar(item.rastreamento.motivo)}</p>` : ""}` + obrasHtmlAnterior(item, mostrarConclusao);
  };
  linhaPlanejamentoHtml = function(obra) {
    if (!obra.fluxoGerenciado) return linhaAnterior(obra);
    const fluxo = obra.fluxo;
    let html = linhaAnterior(obra).replace(/<span class="obras-status">[^<]*<\/span>/,
      `<span class="fluxo-selo ${corFluxoOperacional(fluxo.situacaoGeral)}">${escapar(nomeSituacaoFluxo(obra))}</span>`);
    const acao = fluxo.proximaAcao ? `<button type="button" class="primario pequeno" data-escalar-etapa="${fluxo.proximaAcao}" data-obra-etapa="${obra.id}">${fluxo.proximaAcao === "ENTREGA" ? (fluxo.etapas.some(e => e.tipoExecucao === "ENTREGA") ? "Nova entrega" : "Escalar entrega") : "Escalar montagem"}</button>` : "";
    html = html.replace(/<button[^>]+data-acao-obra="escalar"[^>]*>[\s\S]*?<\/button>/, acao);
    const etapas = fluxo.etapas.map((e, i) => `<li><strong>${e.tipoExecucao === "ENTREGA" ? "🚚 Entrega" : "🛠 Montagem"} · Escalação #${e.formacaoId}${e.equipeExtra ? ' · EQUIPE EXTRA' : ''}</strong>
      <span class="fluxo-selo ${e.situacaoExecucao === "CANCELADA" ? "fluxo-vermelho" : e.resultadoEtapa === "PARCIAL" ? "fluxo-azul" : e.situacaoExecucao === "CONCLUIDA" && e.concluida ? "fluxo-verde" : "fluxo-amarelo"}">${escapar(e.situacaoExecucao)} · ${escapar(e.resultadoEtapa || "Resultado ainda não registrado")}</span><br>
      ${formatarData(e.dataInicio)} a ${formatarData(e.dataFim || e.dataFimPrevista)} · ${escapar(e.equipeDescricao || 'INTEGRANTES NÃO REGISTRADOS NO HISTÓRICO')} · ${escapar(e.veiculos || "Sem veículo registrado")}
      ${e.materialEntregue ? `<br>Material: ${escapar(e.materialEntregue)}` : ""}${e.observacoes ? `<br>${escapar(e.observacoes)}` : ""}${e.observacaoEtapa ? `<br>${escapar(e.observacaoEtapa)}` : ""}
      ${e.reescalaObraId ? `<br>Reescalação da obra #${e.reescalaObraId}` : ""}${e.entregaOrigemObraId ? `<br>Vinculada à entrega da obra #${e.entregaOrigemObraId}` : ""}
      ${e.ultimoEventoEm ? `<br>Último registro: ${escapar(e.ultimoEventoEm)} · ${escapar(e.responsavel || "Operação local")}` : ""}</li>`).join("");
    return html.replace("</article>", `<details class="fluxo-linha-tempo"><summary>Ver histórico das etapas (${fluxo.etapas.length})</summary><ol>${etapas || "<li>Nenhuma etapa escalada.</li>"}</ol></details></article>`);
  };
  const cadastroAnterior = abrirCadastroObra;
  abrirCadastroObra = function(obra = null) {
    cadastroAnterior(obra);
    $("#obra-semana-fluxo").value = obra?.tipoFluxo || "MONTAGEM_INSTALACAO";
    $("#obra-semana-entregas").value = obra?.modalidadeEntregas || "UNICA";
    $("#obra-semana-fluxo").disabled = Boolean(obra?.vinculos.length);
    $("#obra-semana-entregas").disabled = Boolean(obra?.vinculos.length);
  };
  $("#filtro-fluxo-obra").addEventListener("input", () => {
    $("#obras-semana-status").value = $("#filtro-fluxo-obra").value === "CANCELADA" ? "CANCELADA" : "";
    renderizarObrasSemana();
  });
  $("#lista-obras-semana").addEventListener("click", async evento => {
    const botao = evento.target.closest("[data-escalar-etapa]");
    if (!botao) return;
    try {
      const { obra } = await requisitar(`/api/obras-planejadas/${botao.dataset.obraEtapa}`);
      if (obra.fluxo.proximaAcao !== botao.dataset.escalarEtapa) throw new Error("A etapa mudou. Atualize o Planejamento.");
      if (formularioEscalacaoPreenchido() && !window.confirm("Iniciar esta etapa com um novo formulário? Escolha novamente recursos e período.")) return;
      iniciarEtapaDaObra(obra, botao.dataset.escalarEtapa);
    } catch (erro) { mostrarMensagem(erro.message, "erro"); }
  });
  const reescalaAnterior = iniciarReescala;
  iniciarReescala = function(obra) { reescalaAnterior(obra); $("#tipo-execucao").value = obra.tipoExecucao || "MONTAGEM_INSTALACAO"; atualizarCamposExecucao(); };
  const limparAnterior = limparFormulario;
  limparFormulario = function() { limparAnterior(); atualizarCamposExecucao(); };
  const editarAnterior = editarFormacao;
  editarFormacao = async function(id) { await editarAnterior(id); atualizarCamposExecucao(); };
  for (const seletor of ["#tipo-execucao","#modalidade-entrega","#formacao-lider","#equipe-terceirizada","#veiculo-terceirizado","#lista-integrantes","#lista-veiculos-formacao"]) $(seletor).addEventListener("change", atualizarCamposExecucao);
  encerrarFormacaoNaTela = async function(id) {
    try {
      const { formacao } = await requisitar(`/api/formacoes/${id}`);
      abrirResultadosEtapas(formacao);
    } catch (erro) { mostrarMensagem(erro.message,"erro"); }
  };
  document.addEventListener("click", async evento => {
    const resultado = evento.target.closest("[data-resultados-etapas]"), excluir = evento.target.closest("[data-exclusao-segura]");
    try {
      if (resultado) { const { formacao } = await requisitar(`/api/formacoes/${resultado.dataset.resultadosEtapas}`); abrirResultadosEtapas(formacao); }
      if (excluir) await abrirExclusaoSegura(Number(excluir.dataset.exclusaoSegura));
    } catch (erro) { mostrarMensagem(erro.message,"erro"); }
  });
  const link = document.createElement("a"); link.href="/relatorio-operacional.html"; link.className="secundario"; link.textContent="Relatório de entregas e montagens";
  $("#painel-obras-semana").prepend(link);
  atualizarCamposExecucao();
  renderizarObrasSemana();
  renderizarFormacoes();
  renderizarComunicacaoOperacional();
})();

let fluxoResultadoAtual = null;
function abrirResultadosEtapas(formacao, depois = null) {
  fluxoResultadoAtual = { formacao, depois };
  $("#form-resultados-etapas").reset();
  $("#erro-resultados-etapas").textContent="";
  $("#titulo-resultados-etapas").textContent=`${formacao.tipoExecucao === "ENTREGA" ? "🚚 Entrega" : "🛠 Montagem"} — resultados da escalação #${formacao.id}`;
  $("#campos-resultados-etapas").innerHTML = formacao.obras.map(o => `<fieldset class="resultado-obra" data-resultado-obra="${o.id}"><legend>${escapar(o.nome || o.servico)} · ${escapar(o.contratante)} · ${escapar(o.localizacaoNome || o.localizacaoUrl || "Localização não informada")}</legend>
    <label>Resultado real<select data-resultado required><option value="">Escolha o resultado</option>${[["NAO_REALIZADA","Não executada — devolver ao Planejamento"],["PARCIAL","Parcialmente concluída — precisa de nova etapa"],["COMPLETA","Concluída"]].map(([v,t])=>`<option value="${v}" ${o.resultadoEtapa === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    ${formacao.tipoExecucao === "ENTREGA" ? `<p>O que foi entregue? Marque opções ou escreva abaixo.</p><div class="materiais-opcoes">${["Fundo","Ferragem","Cobertura","Componentes","Bobinas","Material completo","Outro"].map(m=>`<label><input type="checkbox" data-material-padrao value="${m}">${m}</label>`).join("")}</div>` : ""}
    <label>Material / etapa — texto livre<input type="text" data-material maxlength="2000" value="${escapar(o.materialEntregue || "")}"></label>
    <label>Observação complementar<textarea data-observacao maxlength="2000">${escapar(o.observacaoEtapa || "")}</textarea></label></fieldset>`).join("");
  const retificar = formacao.situacaoExecucao === "CONCLUIDA";
  $("#titulo-resultados-etapas").textContent = `${retificar ? "Retificar resultado" : "Concluir escalação"} #${formacao.id}`;
  $("#campo-data-conclusao").hidden = retificar;
  $("#data-conclusao").required = !retificar;
  $("#data-conclusao").value = dataLocalIso();
  $("#campo-justificativa-retificacao").hidden = !retificar;
  $("#justificativa-retificacao").required = retificar;
  $("#confirmar-entrega-parcial").closest("label").hidden = formacao.tipoExecucao !== "ENTREGA";
  $("#resultados-etapas").showModal();
}
$("#cancelar-resultados-etapas").addEventListener("click",()=>$("#resultados-etapas").close());
$("#form-resultados-etapas").addEventListener("submit",async evento=>{
  evento.preventDefault(); if (!fluxoResultadoAtual) return;
  const botao=$("#salvar-resultados-etapas");botao.disabled=true;
  try {
    const {formacao,depois}=fluxoResultadoAtual;
    const obras=[...$("#campos-resultados-etapas").querySelectorAll("[data-resultado-obra]")].map(card=>({
      obraId:Number(card.dataset.resultadoObra),resultado:card.querySelector("[data-resultado]").value,
      materialEntregue:[...card.querySelectorAll("[data-material-padrao]:checked")].map(c=>c.value).concat(card.querySelector("[data-material]").value.trim()).filter(Boolean).join(", ") || null,
      observacao:card.querySelector("[data-observacao]").value.trim() || null,confirmarEntregaParcial:$("#confirmar-entrega-parcial").checked,
    }));
    for(const item of obras.filter(o=>o.resultado==="COMPLETA" && formacao.tipoExecucao==="ENTREGA")){
      const obra=formacao.obras.find(o=>o.id===item.obraId);const {obra:plano}=await requisitar(`/api/obras-planejadas/${obra.obraPlanejadaId}`);
      const outras=plano.fluxo.entregasAbertas.filter(id=>id!==formacao.id);if(outras.length){if(!window.confirm(`Outras viagens abertas: #${outras.join(", #")}. Elas continuarão abertas. A montagem só será liberada após encerrá-las. Confirmar esta entrega completa?`))return;item.confirmarOutrasEntregas=true;}
    }
    const retificar = formacao.situacaoExecucao === "CONCLUIDA";
    const resumo = [["COMPLETA","concluída(s)"],["PARCIAL","parcial(is)"],["NAO_REALIZADA","não executada(s)"]].map(([r,t])=>`${obras.filter(o=>o.resultado===r).length} obra(s) ${t}`).join("; ");
    if (!window.confirm(`Resumo ${retificar ? "da retificação" : "do encerramento"}: ${resumo}.\nSomente as obras parciais ou não executadas serão enviadas ao Planejamento para nova escalação. Confirmar?`)) return;
    const resultado=await requisitar(`/api/formacoes/${formacao.id}/${retificar ? "retificacao-resultado" : "conclusao"}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({revisaoObras:formacao.revisaoObras,obras,confirmar:true,dataFim:$("#data-conclusao").value,justificativa:$("#justificativa-retificacao").value})});
    sincronizarFormacao(resultado.formacao);$("#resultados-etapas").close();await carregarObrasSemana();if(depois)await depois();
  } catch(erro){$("#erro-resultados-etapas").textContent=erro.message+" Se a etapa mudou, cancele e reabra para conferir os dados atuais.";}
  finally{botao.disabled=false;}
});

let fluxoExclusaoAtual=null;
function selecaoExclusaoFormulario(){
  const escopo=$("#escopo-exclusao").value, valor=$("#obra-cadeia-exclusao").value;
  return {escopo,...(escopo==="CADEIA" ? valor.startsWith("p:") ? {obraPlanejadaId:Number(valor.slice(2))} : {obraIdOrigem:Number(valor.slice(2))} : {})};
}
async function atualizarPreviaExclusao(){
  if(!fluxoExclusaoAtual)return;
  fluxoExclusaoAtual.previa=null;$("#executar-exclusao").disabled=true;$("#palavra-exclusao").value="";$("#confirmar-efeitos-exclusao").checked=false;
  const selecao=selecaoExclusaoFormulario();const token=Symbol();fluxoExclusaoAtual.token=token;
  try{
    const previa=await requisitar(`/api/formacoes/${fluxoExclusaoAtual.id}/exclusao-previa?${new URLSearchParams(selecao)}`);
    if(fluxoExclusaoAtual.token!==token)return;
    fluxoExclusaoAtual.previa=previa;fluxoExclusaoAtual.selecao=selecao;
    $("#previa-exclusao").innerHTML=`<p><strong>${escapar(previa.aviso)}</strong></p><ul>${previa.formacoes.map(f=>`<li>Escalação #${f.id} · ${escapar(f.tipoExecucao)} · ${f.remocaoTotal?"removida integralmente":"mantida com outras obras"}<ul>${f.removidas.map(o=>`<li>Remover: ${escapar(o.servico)} · ${escapar(o.contratante)}</li>`).join("")}${f.preservadas.map(o=>`<li>Preservar: ${escapar(o.servico)} · ${escapar(o.contratante)}</li>`).join("")}</ul></li>`).join("")}</ul>${previa.bloqueios.map(b=>`<p role="alert">${escapar(b)}</p>`).join("")}`;
    $("#executar-exclusao").disabled=previa.bloqueios.length>0;
  }catch(erro){$("#previa-exclusao").textContent=erro.message;}
}
async function abrirExclusaoSegura(id){
  const {formacao}=await requisitar(`/api/formacoes/${id}`);fluxoExclusaoAtual={id};$("#form-exclusao-segura").reset();$("#erro-exclusao").textContent="";
  const principais=formacao.obras.filter(o=>!o.equipeExtra);
  $("#escopo-exclusao").querySelector('option[value="CADEIA"]').disabled=!principais.length;
  $("#obra-cadeia-exclusao").innerHTML=principais.map(o=>`<option value="${o.obraPlanejadaId ? `p:${o.obraPlanejadaId}` : `o:${o.id}`}">${escapar(o.servico)} · ${escapar(o.contratante)}</option>`).join("");
  $("#exclusao-segura").showModal();await atualizarPreviaExclusao();
}
$("#escopo-exclusao").addEventListener("change",atualizarPreviaExclusao);$("#obra-cadeia-exclusao").addEventListener("change",atualizarPreviaExclusao);
$("#cancelar-exclusao").addEventListener("click",()=>$("#exclusao-segura").close());
$("#form-exclusao-segura").addEventListener("submit",async evento=>{
  evento.preventDefault();const atual=fluxoExclusaoAtual;if(!atual?.previa||atual.previa.bloqueios.length)return;
  $("#executar-exclusao").disabled=true;
  try{
    await requisitar(`/api/formacoes/${atual.id}/exclusao`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...atual.selecao,revisao:atual.previa.revisao,palavra:$("#palavra-exclusao").value,confirmar:$("#confirmar-efeitos-exclusao").checked})});
    $("#exclusao-segura").close();await Promise.all([carregarTudo(),carregarObrasSemana()]);mostrarMensagem("Exclusão concluída. Cadastros e demais obras preservados.");
  }catch(erro){$("#erro-exclusao").textContent=erro.message;atual.previa=null;}
});
