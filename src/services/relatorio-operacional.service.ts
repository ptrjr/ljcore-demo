import { listarObrasPlanejadas, validarPeriodoObraPlanejada } from "../database/obra-planejada.repository.js";
import { etapasDaObra } from "../database/fluxo-obra.repository.js";
import { raizReescala, pendenciaAtendida } from "../database/obra-nao-concluida.repository.js";

export function gerarRelatorioOperacional(filtros: { inicio?: string; fim?: string; etapa?: string; servico?: string; cliente?: string; situacao?: string; equipe?: string; veiculo?: string } = {}) {
  if (filtros.inicio || filtros.fim) validarPeriodoObraPlanejada(filtros.inicio!, filtros.fim!);
  if (filtros.etapa && !["ENTREGA","MONTAGEM_INSTALACAO"].includes(filtros.etapa)) throw new Error("Etapa inválida.");
  const normal = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  const inclui = (valor: unknown, busca?: string) => !busca || normal(valor).includes(normal(busca));
  const obras = listarObrasPlanejadas().filter(o => (filtros.situacao === "CANCELADA" || o.situacao !== "CANCELADA")
    && inclui(o.servico,filtros.servico) && inclui(o.contratante,filtros.cliente)
    && (!filtros.situacao || o.fluxo.situacaoGeral === filtros.situacao || o.fluxo.etapas.some(e => e.resultadoEtapa === filtros.situacao || e.situacaoExecucao === filtros.situacao)));
  const itens = obras.flatMap(o => {
    const etapas = o.fluxo.etapas.filter(e => (filtros.situacao === "CANCELADA" ? e.situacaoExecucao === "CANCELADA" || o.situacao === "CANCELADA" : e.situacaoExecucao !== "CANCELADA")
      && (!filtros.etapa || e.tipoExecucao === filtros.etapa)
      && (!filtros.inicio || e.dataInicio <= filtros.fim! && (e.dataFim ?? e.dataFimPrevista) >= filtros.inicio)
      && inclui(`${e.equipeNome} ${e.equipeDescricao}`,filtros.equipe) && inclui(e.veiculos,filtros.veiculo)
      && (!filtros.situacao || [o.fluxo.situacaoGeral,e.resultadoEtapa,e.situacaoExecucao].includes(filtros.situacao)));
    const pendenteSemEtapa = !["OBRA_CONCLUIDA","CANCELADA"].includes(o.fluxo.situacaoGeral) && !filtros.inicio && !filtros.equipe && !filtros.veiculo && (!filtros.etapa || filtros.etapa === o.fluxo.etapaAtual);
    if (!etapas.length && !pendenteSemEtapa) return [];
    return [{ obraId: o.id as number | null, cliente: o.contratante, servico: o.servico, localizacao: o.localizacaoNome,
      situacaoGeral: o.fluxo.situacaoGeral, fluxoGerenciado: o.fluxoGerenciado, etapas }];
  });
  const manuais=etapasDaObra(null), cadeias=new Map<number,typeof manuais>();
  for(const e of manuais){const raiz=raizReescala(e.obraId);cadeias.set(raiz,[...(cadeias.get(raiz)||[]),e]);}
  for (const [raiz,historico] of cadeias) {
    const e=historico.find(t=>t.obraId===raiz) || historico[0];
    const atendida=(e.situacaoExecucao === "CONCLUIDA" && Boolean(e.concluida)) || pendenciaAtendida(raiz);
    const situacaoGeral = atendida ? "OBRA_CONCLUIDA" : historico.every(t=>t.situacaoExecucao==="CANCELADA") ? "CANCELADA" : "PENDENTE_MONTAGEM";
    const etapas=historico.filter(t=>(!filtros.etapa || filtros.etapa===t.tipoExecucao)
      && inclui(`${t.equipeNome} ${t.equipeDescricao}`,filtros.equipe) && inclui(t.veiculos,filtros.veiculo)
      && (!filtros.inicio || t.dataInicio<=filtros.fim! && (t.dataFim??t.dataFimPrevista)>=filtros.inicio));
    if ((filtros.situacao === "CANCELADA" ? e.situacaoExecucao !== "CANCELADA" : e.situacaoExecucao === "CANCELADA")
      || (filtros.etapa && filtros.etapa !== e.tipoExecucao) || !inclui(e.servico,filtros.servico) || !inclui(e.contratante,filtros.cliente)
      || !etapas.length
      || (filtros.situacao && ![situacaoGeral,e.situacaoExecucao,e.resultadoEtapa].includes(filtros.situacao))) continue;
    itens.push({ obraId:raiz,cliente:e.contratante,servico:e.servico,localizacao:e.localizacaoNome,situacaoGeral,fluxoGerenciado:false,etapas });
  }
  const etapas = itens.flatMap(i => i.etapas), realizadas = etapas.filter(e => e.situacaoExecucao === "CONCLUIDA");
  return { filtros, criterioSituacao:"Situação atual da obra. O período seleciona tentativas pelas datas de execução; a situação atual pode resultar de tentativas posteriores ao período.", itens, resumo: {
    obrasUnicas:itens.length, tentativas:etapas.length,
    entregasRealizadas: realizadas.filter(e => e.tipoExecucao === "ENTREGA" && e.resultadoEtapa !== "NAO_REALIZADA").length,
    entregasParciais: realizadas.filter(e => e.tipoExecucao === "ENTREGA" && e.resultadoEtapa === "PARCIAL").length,
    entregasCompletas: realizadas.filter(e => e.tipoExecucao === "ENTREGA" && e.resultadoEtapa === "COMPLETA").length,
    entregasPendentes: itens.filter(i => ["PENDENTE_ENTREGA","ENTREGA_EM_ANDAMENTO"].includes(i.situacaoGeral)).length,
    montagensRealizadas: realizadas.filter(e => e.tipoExecucao === "MONTAGEM_INSTALACAO" && (e.resultadoEtapa !== "NAO_REALIZADA" && e.resultadoEtapa !== null || e.concluida)).length,
    montagensParciais: realizadas.filter(e => e.tipoExecucao === "MONTAGEM_INSTALACAO" && e.resultadoEtapa === "PARCIAL").length,
    montagensPendentes: itens.filter(i => ["PENDENTE_MONTAGEM","MONTAGEM_PARCIAL","MONTAGEM_EM_ANDAMENTO"].includes(i.situacaoGeral)).length,
    aguardandoNovaEntrega: itens.filter(i => i.situacaoGeral === "ENTREGA_PARCIAL").length,
    aguardandoMontagem: itens.filter(i => i.situacaoGeral === "PENDENTE_MONTAGEM").length,
    obrasConcluidas: itens.filter(i => i.situacaoGeral === "OBRA_CONCLUIDA").length,
    etapasCanceladas: etapas.filter(e => e.situacaoExecucao === "CANCELADA").length,
    entregasCanceladas: etapas.filter(e => e.situacaoExecucao === "CANCELADA" && e.tipoExecucao === "ENTREGA").length,
    montagensCanceladas: etapas.filter(e => e.situacaoExecucao === "CANCELADA" && e.tipoExecucao === "MONTAGEM_INSTALACAO").length,
  } };
}
