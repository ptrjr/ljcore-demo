import { database } from "./database.js";

export type TipoFluxo = "ENTREGA_COM_MONTAGEM" | "ENTREGA_SEM_MONTAGEM" | "MONTAGEM_INSTALACAO";
export type TipoExecucao = "ENTREGA" | "MONTAGEM_INSTALACAO";
export type ResultadoEtapa = "NAO_REALIZADA" | "PARCIAL" | "COMPLETA";
export type ModalidadeEntrega = "PROPRIA" | "TERCEIRIZADA" | "MISTA" | "SOMENTE_VEICULO" | "TRANSPORTADORA" | "FORNECEDOR" | "SEM_VEICULO";
export function validarExecucao(valor: unknown): TipoExecucao {
  if (valor !== "ENTREGA" && valor !== "MONTAGEM_INSTALACAO") throw new Error("Tipo de execução inválido.");
  return valor;
}
export function dadosEntrega(tipo: TipoExecucao, modalidade: unknown, operador: unknown) {
  const modalidadeEntrega = modalidade ?? "PROPRIA";
  if (!["PROPRIA","TERCEIRIZADA","MISTA","SOMENTE_VEICULO","TRANSPORTADORA","FORNECEDOR","SEM_VEICULO"].includes(String(modalidadeEntrega))) throw new Error("Modalidade de entrega inválida.");
  if (operador != null && (typeof operador !== "string" || operador.trim().length > 200)) throw new Error("Informe transportadora/fornecedor em até 200 caracteres.");
  if (tipo !== "ENTREGA" && (modalidadeEntrega !== "PROPRIA" || operador)) throw new Error("Modalidade de entrega só se aplica a entregas.");
  return { modalidadeEntrega: String(modalidadeEntrega), operadorEntrega: typeof operador === "string" ? operador.trim() || null : null };
}
export function etapasDaObra(planejamentoId: number | null) {
  const registros = database.prepare(`SELECT o.id AS obraId, o.servico, o.contratante, o.localizacao_nome AS localizacaoNome, f.id AS formacaoId, f.tipo_execucao AS tipoExecucao,
    f.status_aprovacao AS statusAprovacao, f.situacao_execucao AS situacaoExecucao,
    o.equipe_extra AS equipeExtra, o.resultado_etapa AS resultadoEtapa, o.concluida, o.material_entregue AS materialEntregue,
    o.observacao_etapa AS observacaoEtapa, o.observacoes, o.reescala_obra_id AS reescalaObraId,
    o.entrega_origem_obra_id AS entregaOrigemObraId, o.data_inicio AS dataInicio, o.data_fim_prevista AS dataFimPrevista,
    f.data_fim AS dataFim, f.criado_em AS criadoEm, e.nome AS equipeNome,
    (SELECT h.criado_em FROM historico_formacoes_equipe h WHERE h.formacao_id=f.id ORDER BY h.id DESC LIMIT 1) AS ultimoEventoEm,
    (SELECT h.usuario_nome FROM historico_formacoes_equipe h WHERE h.formacao_id=f.id ORDER BY h.id DESC LIMIT 1) AS responsavel,
    COALESCE(l.nome, f.operador_entrega, 'Sem líder interno') AS liderNome,
    l.nome AS liderProprioNome,
    (SELECT json_group_array(nome) FROM (SELECT p.nome FROM integrantes_formacao i JOIN funcionarios p ON p.id=i.funcionario_id WHERE i.formacao_id=f.id AND p.id IS NOT f.lider_id ORDER BY p.nome)) AS integrantesJson,
    (SELECT json_group_array(nome) FROM (SELECT t.nome FROM terceirizados_formacao i JOIN terceirizados t ON t.id=i.terceirizado_id WHERE i.formacao_id=f.id ORDER BY t.nome)) AS terceirosJson,
    f.equipe_terceirizada AS equipeTerceirizada, f.veiculo_terceirizado AS veiculoTerceirizado,
    f.modalidade_entrega AS modalidadeEntrega, f.operador_entrega AS operadorEntrega,
    (SELECT group_concat(v.placa, ', ') FROM veiculos_formacao vf JOIN veiculos v ON v.id=vf.veiculo_id WHERE vf.formacao_id=f.id) AS veiculos
    FROM obras_formacao o JOIN formacoes_equipe f ON f.id=o.formacao_id
    JOIN equipes e ON e.id=f.equipe_id LEFT JOIN funcionarios l ON l.id=f.lider_id
    WHERE o.obra_planejada_id IS ? ORDER BY f.id, o.ordem`).all(planejamentoId) as unknown as Array<{
      integrantesJson: string; terceirosJson: string; liderProprioNome: string | null;
      equipeExtra: number; servico: string; contratante: string; localizacaoNome: string | null;
      obraId: number; formacaoId: number; tipoExecucao: TipoExecucao; statusAprovacao: string; situacaoExecucao: string;
      resultadoEtapa: ResultadoEtapa | null; concluida: number; materialEntregue: string | null; observacaoEtapa: string | null;
      entregaOrigemObraId: number | null; reescalaObraId: number | null; dataInicio: string; dataFimPrevista: string;
      dataFim: string | null; equipeNome: string; liderNome: string; veiculos: string | null;
    }>;
  return registros.map(({ integrantesJson, terceirosJson, ...registro }) => {
    const integrantes = JSON.parse(integrantesJson) as string[], terceirizados = JSON.parse(terceirosJson) as string[];
    const equipeDescricao = [registro.liderProprioNome ? `LÍDER: ${registro.liderProprioNome}` : null,
      integrantes.length ? `INTEGRANTES: ${integrantes.join(', ')}` : null,
      terceirizados.length ? `TERCEIRIZADOS / DIARISTAS: ${terceirizados.join(', ')}` : null].filter(Boolean).join(' · ')
      || 'INTEGRANTES NÃO REGISTRADOS NO HISTÓRICO';
    return { ...registro, integrantes, terceirizados, equipeDescricao };
  });
}
export function fluxoDaObra(id: number, ignorarFormacaoId = 0) {
  const obra = database.prepare(`SELECT tipo_fluxo AS tipoFluxo, modalidade_entregas AS modalidadeEntregas,
    fluxo_gerenciado AS gerenciado, situacao FROM obras_planejadas WHERE id=?`).get(id) as {
      tipoFluxo: TipoFluxo; modalidadeEntregas: "UNICA" | "PARCIAL"; gerenciado: number; situacao: string;
    } | undefined;
  if (!obra) throw new Error("Obra planejada não encontrada.");
  const etapas = etapasDaObra(id);
  // Reforços têm resultado próprio; o avanço global continua sendo explícito na equipe principal.
  const validas = etapas.filter(e => !e.equipeExtra && e.formacaoId !== ignorarFormacaoId && e.situacaoExecucao !== "CANCELADA" && ["LIBERADA","APROVADA"].includes(e.statusAprovacao));
  const entregas = validas.filter(e => e.tipoExecucao === "ENTREGA"), montagens = validas.filter(e => e.tipoExecucao === "MONTAGEM_INSTALACAO");
  const completa = (e: typeof etapas[number]) => e.situacaoExecucao === "CONCLUIDA" && (e.resultadoEtapa ? e.resultadoEtapa === "COMPLETA" : Boolean(e.concluida));
  const parcial = (e: typeof etapas[number]) => e.situacaoExecucao === "CONCLUIDA" && e.resultadoEtapa === "PARCIAL";
  const entregaCompleta = [...entregas].reverse().find(completa), montagemCompleta = montagens.some(completa);
  const exigeEntrega = obra.tipoFluxo !== "MONTAGEM_INSTALACAO", exigeMontagem = obra.tipoFluxo !== "ENTREGA_SEM_MONTAGEM";
  const entregasAbertas = entregas.filter(e => e.situacaoExecucao !== "CONCLUIDA");
  const montagemLiberada = exigeMontagem && (!exigeEntrega || Boolean(entregaCompleta) && !entregasAbertas.length);
  const concluida = exigeMontagem ? montagemCompleta : Boolean(entregaCompleta) && !entregasAbertas.length;
  const montagemAtiva = montagens.find(e => e.situacaoExecucao !== "CONCLUIDA");
  let situacaoGeral = concluida ? "OBRA_CONCLUIDA" : montagemLiberada
    ? montagens.some(parcial) ? "MONTAGEM_PARCIAL" : montagemAtiva?.situacaoExecucao === "EM_ANDAMENTO" || montagemAtiva?.situacaoExecucao === "PAUSADA" ? "MONTAGEM_EM_ANDAMENTO" : "PENDENTE_MONTAGEM"
    : entregas.some(parcial) ? "ENTREGA_PARCIAL"
    : entregas.some(e => ["EM_ANDAMENTO","PAUSADA"].includes(e.situacaoExecucao)) ? "ENTREGA_EM_ANDAMENTO" : "PENDENTE_ENTREGA";
  if (obra.situacao === "CANCELADA") situacaoGeral = "CANCELADA";
  return { tipoFluxo: obra.tipoFluxo, modalidadeEntregas: obra.modalidadeEntregas, fluxoGerenciado: Boolean(obra.gerenciado),
    exigeEntrega, exigeMontagem, entregaCompleta: Boolean(entregaCompleta), entregaOrigemObraId: entregaCompleta?.obraId ?? null,
    montagemLiberada, situacaoGeral, etapaAtual: montagemLiberada ? "MONTAGEM_INSTALACAO" : "ENTREGA",
    entregasAbertas: entregasAbertas.map(e => e.formacaoId),
    proximaAcao: obra.situacao === "CANCELADA" || concluida || entregaCompleta && entregasAbertas.length ? null : montagemLiberada ? (montagemAtiva ? null : "MONTAGEM_INSTALACAO") : "ENTREGA",
    etapas };
}

// Chamado dentro da transação que salva/encerra a escalação, nunca apenas no formulário.
export function validarVinculoEtapa(planejamentoId: number | null, tipo: TipoExecucao, formacaoId: number, equipeExtra = false) {
  if (!planejamentoId) {
    if (tipo === "ENTREGA") throw new Error("Vincule a entrega a uma obra original no Planejamento.");
    return null;
  }
  const fluxo = fluxoDaObra(planejamentoId, formacaoId);
  if (equipeExtra) {
    if (fluxo.situacaoGeral === "CANCELADA") throw new Error("Obra cancelada não aceita equipe extra.");
    const fonte = fluxo.etapas.find(e => e.formacaoId !== formacaoId && e.tipoExecucao === tipo
      && ["LIBERADA","APROVADA"].includes(e.statusAprovacao) && !["CONCLUIDA","CANCELADA"].includes(e.situacaoExecucao));
    if (!fonte) throw new Error("Equipe extra exige uma escalação ativa da mesma etapa nesta obra.");
    return { ...fluxo, entregaOrigemObraId: fonte.entregaOrigemObraId };
  }
  if (!fluxo.fluxoGerenciado) {
    if (tipo === "ENTREGA") throw new Error("Configure o fluxo de entrega da obra no Planejamento.");
    return null;
  }
  if (fluxo.situacaoGeral === "CANCELADA" || fluxo.situacaoGeral === "OBRA_CONCLUIDA") throw new Error("Obra cancelada ou já finalizada. Recarregue o Planejamento.");
  if (tipo === "ENTREGA") {
    if (!fluxo.exigeEntrega || fluxo.entregaCompleta) throw new Error("Esta obra não aceita nova entrega nesta etapa.");
    if (fluxo.modalidadeEntregas === "UNICA" && fluxo.entregasAbertas.length) throw new Error(`Esta obra tem entrega única já aberta na escalação #${fluxo.entregasAbertas.join(', #')}. Registre o resultado dessa viagem antes de criar outra.`);
  } else {
    if (!fluxo.montagemLiberada) throw new Error("Montagem só pode ser escalada após a entrega completa.");
    if (fluxo.etapas.some(e => !e.equipeExtra && e.formacaoId !== formacaoId && e.tipoExecucao === "MONTAGEM_INSTALACAO"
      && e.situacaoExecucao !== "CANCELADA" && e.situacaoExecucao !== "CONCLUIDA" && ["LIBERADA","APROVADA"].includes(e.statusAprovacao))) {
      throw new Error("Já existe uma montagem ativa para esta obra.");
    }
  }
  return fluxo;
}

// Uma execução salva pode receber seu resultado mesmo se o cadastro for
// cancelado ou outra viagem avançar a obra. Isso não autoriza criar etapas.
export function validarEtapaExistente(planejamentoId: number | null, tipo: TipoExecucao, formacaoId: number) {
  if (!planejamentoId) return validarVinculoEtapa(planejamentoId,tipo,formacaoId);
  const fluxo=fluxoDaObra(planejamentoId,formacaoId);
  if (!fluxo.fluxoGerenciado) return tipo === "ENTREGA" ? validarVinculoEtapa(planejamentoId,tipo,formacaoId) : null;
  if (!fluxo.etapas.some(e=>e.formacaoId===formacaoId && e.tipoExecucao===tipo && ["LIBERADA","APROVADA"].includes(e.statusAprovacao) && !["CONCLUIDA","CANCELADA"].includes(e.situacaoExecucao))) throw new Error("A etapa existente não está aberta para registrar resultados.");
  return fluxo;
}
