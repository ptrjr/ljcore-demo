import { pendenciaAtendida, validarPendenciaReescala, listarTentativasReescala, raizReescala, listarObrasNaoConcluidas } from "./obra-nao-concluida.repository.js";
import { createHash } from "node:crypto";
import { database } from "./database.js";
import { buscarObraPlanejada } from "./obra-planejada.repository.js";
import { validarEtapaExistente, validarVinculoEtapa, validarExecucao, dadosEntrega, fluxoDaObra, type TipoExecucao, type ResultadoEtapa } from "./fluxo-obra.repository.js";
import { aplicabilidadeRastreamento } from "../services/rastreamento-aplicavel.service.js";
import { sqlFimRealNaTroca, sqlVeiculoTransferido } from "./troca-escalacao.repository.js";

export type StatusAprovacaoFormacao =
  | "RASCUNHO"
  | "AGUARDANDO_APROVACAO"
  | "APROVADA"
  | "LIBERADA"
  | "REJEITADA";

export type SituacaoExecucaoFormacao =
  | "PLANEJADA"
  | "EM_ANDAMENTO"
  | "PAUSADA"
  | "CONCLUIDA"
  | "CANCELADA";

export type TipoConflitoFormacao =
  | "VEICULO"
  | "FUNCIONARIO"
  | "TERCEIRIZADO";

export interface ConflitoFormacao {
  tipo: TipoConflitoFormacao;
  mensagem: string;
  formacaoId: number;
  nome: string;
}

export class ConflitoFormacaoError extends Error {
  conflitos: ConflitoFormacao[];

  constructor(conflitos: ConflitoFormacao[]) {
    super(
      "Foram encontrados conflitos no período informado."
    );

    this.name = "ConflitoFormacaoError";
    this.conflitos = conflitos;
  }
}

function envolveEquipeExtra(obras: NovaObraFormacao[], conflitos: ConflitoFormacao[]): boolean {
  return obras.some(o => o.equipeExtra) || conflitos.some(c =>
    database.prepare('SELECT 1 FROM obras_formacao WHERE formacao_id=? AND equipe_extra=1 LIMIT 1').get(c.formacaoId));
}

export interface NovaFormacao {
  tipoExecucao?: TipoExecucao;
  modalidadeEntrega?: string;
  operadorEntrega?: string | null;
  equipeTerceirizada?: boolean;
  veiculoTerceirizado?: boolean;
  rascunho?: boolean;
  equipeId: number;
  veiculoId?: number | null;
  veiculosIds?: number[];
  liderId?: number | null;
  dataInicio: string;

  /*
   * Mantido para compatibilidade com a tela antiga.
   * Em novas escalações, dataFim representa a previsão.
   */
  dataFim?: string | null;
  dataFimPrevista?: string | null;

  integrantesIds: number[];
  terceirizadosIds?: number[];
  servico?: string | null;
  contratante?: string | null;
  localizacaoNome?: string | null;
  localizacaoUrl?: string | null;
  observacoes?: string | null;
  confirmarConflitos?: boolean;
  usuarioId?: number | null;
  usuarioNome?: string | null;
  obras?: NovaObraFormacao[];
}

export interface NovaObraFormacao {
  equipeExtra?: boolean;
  materialEntregue?: string | null;
  reescalaObraId?: number | null;
  id?: number;
  nome?: string | null;
  obraPlanejadaId?: number | null;
  obraPlanejadaVersao?: number | null;
  servico: string;
  servicos?: ServicoObra[];
  contratante: string;
  localizacaoNome?: string | null;
  localizacaoUrl?: string | null;
  observacoes?: string | null;
  dataInicio: string;
  dataFimPrevista: string;
}

export interface ServicoObra {
  nome: string;
  quantidade: number;
}

export interface ObraFormacao extends NovaObraFormacao {
  fluxoGerenciado?: boolean;
  resultadoEtapa: ResultadoEtapa | null;
  observacaoEtapa: string | null;
  entregaOrigemObraId: number | null;
  id: number;
  ordem: number;
  concluida: boolean;
  planejamentoSituacao?: string | null;
  planejamentoVersaoAtual?: number | null;
  reescalacoes?: ReturnType<typeof listarTentativasReescala>;
}

export interface AtualizacaoFormacao {
  revisaoObras?: unknown;
  tipoExecucao?: TipoExecucao;
  modalidadeEntrega?: string;
  operadorEntrega?: string | null;
  equipeTerceirizada?: boolean;
  veiculoTerceirizado?: boolean;
  rascunho?: boolean;
  equipeId?: number;
  veiculoId?: number | null;
  veiculosIds?: number[];
  liderId?: number | null;
  dataInicio?: string;
  dataFimPrevista?: string | null;
  integrantesIds?: number[];
  terceirizadosIds?: number[];
  servico?: string | null;
  contratante?: string | null;
  localizacaoNome?: string | null;
  localizacaoUrl?: string | null;
  observacoes?: string | null;
  confirmarConflitos?: boolean;
  usuarioId?: number | null;
  usuarioNome?: string | null;
  obras?: NovaObraFormacao[];
}

export interface VeiculoFormacao {
  id: number;
  placa: string;
  descricao: string | null;
  principal: boolean;
}

export interface IntegranteFormacao {
  id: number;
  nome: string;
  numeroFolha: string | null;
}

export interface FormacaoEquipe {
  tipoExecucao: TipoExecucao;
  modalidadeEntrega: string;
  operadorEntrega: string | null;
  rastreamento: ReturnType<typeof aplicabilidadeRastreamento>;
  equipeTerceirizada: boolean;
  veiculoTerceirizado: boolean;
  revisaoObras: string;
  id: number;
  equipeId: number;
  equipeNome: string;

  /* Veículo principal mantido para o rastreador antigo. */
  veiculoId: number | null;
  veiculoPlaca: string;
  veiculos: VeiculoFormacao[];

  liderId: number | null;
  liderNome: string;
  dataInicio: string;
  dataFimPrevista: string | null;
  dataFim: string | null;
  servico: string | null;
  contratante: string | null;
  localizacaoNome: string | null;
  localizacaoUrl: string | null;
  observacoes: string | null;
  statusAprovacao: StatusAprovacaoFormacao;
  situacaoExecucao: SituacaoExecucaoFormacao;
  motivoRejeicao: string | null;
  aprovadoEm: string | null;
  criadoEm: string;
  atualizadoEm: string;
  integrantes: IntegranteFormacao[];
  terceirizados: { id: number; nome: string }[];
  obras: ObraFormacao[];
}

export interface HistoricoFormacao {
  id: number;
  formacaoId: number;
  tipo: string;
  descricao: string;
  dadosAnterioresJson: string | null;
  dadosNovosJson: string | null;
  usuarioId: number | null;
  usuarioNome: string | null;
  criadoEm: string;
}

interface DadosPlanejamento {
  equipeId: number;
  veiculosIds: number[];
  liderId: number | null;
  dataInicio: string;
  dataFimPrevista: string | null;
  integrantesIds: number[];
  terceirizadosIds?: number[];
}

function normalizarRecursos(dados: Pick<NovaFormacao,"liderId"|"integrantesIds"|"veiculoId"|"veiculosIds"|"equipeTerceirizada"|"veiculoTerceirizado">, tipoExecucao: TipoExecucao = "MONTAGEM_INSTALACAO") {
  for(const flag of [dados.equipeTerceirizada,dados.veiculoTerceirizado]) {
    if(flag !== undefined && typeof flag !== 'boolean') throw new Error('Informe os controles de terceirização como verdadeiro ou falso.');
  }
  const equipeTerceirizada=dados.equipeTerceirizada===true, veiculoTerceirizado=dados.veiculoTerceirizado===true;
  if(veiculoTerceirizado && (dados.veiculoId != null || dados.veiculosIds?.length)) throw new Error('Veículo terceirizado não pode ter vínculo com veículo interno.');
  if(equipeTerceirizada && dados.liderId != null) throw new Error('Equipe terceirizada não utiliza líder interno.');
  if(!equipeTerceirizada && (tipoExecucao !== "ENTREGA" || dados.liderId != null)) validarId(dados.liderId!, 'O líder');
  const liderId=equipeTerceirizada ? null : dados.liderId ?? null;
  const veiculosIds=veiculoTerceirizado ? [] : tipoExecucao === "ENTREGA" && !dados.veiculoId && !dados.veiculosIds?.length ? [] : obterVeiculosIds(dados);
  if(!Array.isArray(dados.integrantesIds)) throw new Error('A lista de integrantes é inválida.');
  const integrantesIds=liderId===null ? [...new Set(dados.integrantesIds)] : obterIntegrantesIds(liderId,dados.integrantesIds);
  if(integrantesIds.some(id=>!Number.isInteger(id)||id<=0)) throw new Error('Há um integrante inválido na escalação.');
  return {equipeTerceirizada,veiculoTerceirizado,liderId,veiculosIds,integrantesIds};
}

function validarTerceirizados(idsRecebidos: unknown): number[] {
  if (!Array.isArray(idsRecebidos)) throw new Error("A lista de terceirizados é inválida.");
  const ids = [...new Set(idsRecebidos)];
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new Error("Há um terceirizado inválido na escalação.");
  }
  if (ids.length) {
    const encontrados = database.prepare(`SELECT COUNT(*) AS quantidade FROM terceirizados
      WHERE id IN (${ids.map(() => "?").join(",")})`).get(...ids) as { quantidade: number };
    if (Number(encontrados.quantidade) !== ids.length) {
      throw new Error("Um ou mais terceirizados não foram encontrados.");
    }
  }
  return ids;
}

function salvarTerceirizadosFormacao(formacaoId: number, ids: number[]): void {
  database.prepare("DELETE FROM terceirizados_formacao WHERE formacao_id = ?").run(formacaoId);
  const inserir = database.prepare("INSERT INTO terceirizados_formacao (formacao_id, terceirizado_id) VALUES (?, ?)");
  ids.forEach((id) => inserir.run(formacaoId, id));
}

function dataIsoValida(data: string): boolean {
  if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;
  const valor = new Date(`${data}T12:00:00Z`);
  return !Number.isNaN(valor.getTime()) && valor.toISOString().slice(0, 10) === data;
}

function textoOpcional(
  valor: string | null | undefined,
  limite: number,
  campo: string,
  caixaAlta = true
): string | null {
  if (valor != null && typeof valor !== "string") throw new Error(`${campo} deve ser um texto.`);
  const recebido = valor?.trim() || null;
  const texto = caixaAlta ? recebido?.split(/(https?:\/\/[^\s<>]+)/gi).map(parte => /^https?:\/\//i.test(parte) ? parte : parte.toLocaleUpperCase("pt-BR")).join('') || null : recebido;

  if (texto && texto.length > limite) {
    throw new Error(
      `${campo} deve possuir no máximo ${limite} caracteres.`
    );
  }

  return texto;
}

function validarId(id: number, campo: string): void {
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error(`${campo} é inválido.`);
  }
}

function normalizarIds(ids: number[]): number[] {
  const resultado = [
    ...new Set(ids.map(Number)),
  ];

  if (
    resultado.length === 0 ||
    resultado.some(
      (id) => !Number.isInteger(id) || id <= 0
    )
  ) {
    throw new Error(
      "Informe ao menos um veículo válido."
    );
  }

  return resultado;
}

function obterVeiculosIds(
  dados: {
    veiculoId?: number | null;
    veiculosIds?: number[];
  }
): number[] {
  const recebidos = [
    ...(dados.veiculosIds ?? []),
  ];

  if (
    dados.veiculoId &&
    !recebidos.includes(dados.veiculoId)
  ) {
    recebidos.unshift(dados.veiculoId);
  }

  return normalizarIds(recebidos);
}

function obterIntegrantesIds(
  liderId: number,
  integrantesIds: number[]
): number[] {
  const integrantes = [
    ...new Set([
      liderId,
      ...integrantesIds.map(Number),
    ]),
  ];

  if (
    integrantes.some(
      (id) => !Number.isInteger(id) || id <= 0
    )
  ) {
    throw new Error(
      "Há um integrante inválido na formação."
    );
  }

  return integrantes;
}

function validarPeriodo(
  dataInicio: string,
  dataFimPrevista: string | null
): void {
  if (!dataIsoValida(dataInicio)) {
    throw new Error(
      "A data inicial deve estar no formato AAAA-MM-DD."
    );
  }

  if (
    dataFimPrevista &&
    !dataIsoValida(dataFimPrevista)
  ) {
    throw new Error(
      "A previsão de término deve estar no formato AAAA-MM-DD."
    );
  }

  if (
    dataFimPrevista &&
    dataFimPrevista < dataInicio
  ) {
    throw new Error(
      "A previsão de término não pode ser anterior à data inicial."
    );
  }
}

function validarLocalizacaoUrl(
  localizacaoUrl: string | null
): void {
  if (!localizacaoUrl) {
    return;
  }

  try {
    const url = new URL(localizacaoUrl);

    if (
      url.protocol !== "http:" &&
      url.protocol !== "https:"
    ) {
      throw new Error();
    }
  } catch {
    throw new Error(
      "O link da localização deve ser uma URL válida."
    );
  }
}

function validarCadastros(
  dados: DadosPlanejamento
): void {
  const equipe = database
    .prepare(`
      SELECT id
      FROM equipes
      WHERE id = ?
        AND ativo = 1
    `)
    .get(dados.equipeId);

  if (!equipe) {
    throw new Error("Equipe ativa não encontrada.");
  }

  const marcadoresVeiculos = dados.veiculosIds
    .map(() => "?")
    .join(", ");

  const veiculosEncontrados = database
    .prepare(`
      SELECT COUNT(*) AS quantidade
      FROM veiculos
      WHERE id IN (${marcadoresVeiculos})
        AND ativo = 1
    `)
    .get(...dados.veiculosIds) as {
      quantidade: number;
    };

  if (
    Number(veiculosEncontrados.quantidade) !==
    dados.veiculosIds.length
  ) {
    throw new Error(
      "Um ou mais veículos não foram encontrados ou estão inativos."
    );
  }

  const marcadoresFuncionarios = dados.integrantesIds
    .map(() => "?")
    .join(", ");

  const funcionariosEncontrados = database
    .prepare(`
      SELECT COUNT(*) AS quantidade
      FROM funcionarios
      WHERE id IN (${marcadoresFuncionarios})
        AND ativo = 1
    `)
    .get(...dados.integrantesIds) as {
      quantidade: number;
    };

  if (
    Number(funcionariosEncontrados.quantidade) !==
    dados.integrantesIds.length
  ) {
    throw new Error(
      "Um ou mais integrantes não foram encontrados ou estão inativos."
    );
  }
}

function intervaloFinal(
  dataFimPrevista: string | null
): string {
  return dataFimPrevista ?? "9999-12-31";
}

export function verificarConflitosFormacao(
    dados: DadosPlanejamento,
  ignorarFormacaoId?: number
): ConflitoFormacao[] {
  const conflitos: ConflitoFormacao[] = [];
  const dataFinal = intervaloFinal(
    dados.dataFimPrevista
  );
  const ignorarId = ignorarFormacaoId ?? 0;

  const marcadoresVeiculos = dados.veiculosIds
    .map(() => "?")
    .join(", ");

  const conflitosVeiculos = database
    .prepare(`
      SELECT DISTINCT
        formacao.id AS formacaoId,
        veiculo.placa AS nome
      FROM formacoes_equipe formacao

      INNER JOIN veiculos_formacao vinculo
        ON vinculo.formacao_id = formacao.id

      INNER JOIN veiculos veiculo
        ON veiculo.id = vinculo.veiculo_id

      WHERE vinculo.veiculo_id IN (
        ${marcadoresVeiculos}
      )
        AND formacao.id <> ?
        AND formacao.status_aprovacao <> 'REJEITADA'
        AND formacao.situacao_execucao <> 'CANCELADA'
        AND formacao.data_inicio <= ?
        AND COALESCE(
          formacao.data_fim,
          formacao.data_fim_prevista,
          '9999-12-31'
        ) >= ?
        AND NOT ${sqlFimRealNaTroca("formacao", "?")}
      ORDER BY veiculo.placa
    `)
    .all(
      ...dados.veiculosIds,
      ignorarId,
      dataFinal,
      dados.dataInicio,
      dados.dataInicio
    ) as unknown as {
      formacaoId: number;
      nome: string;
    }[];

  for (const conflito of conflitosVeiculos) {
    conflitos.push({
      tipo: "VEICULO",
      formacaoId: conflito.formacaoId,
      nome: conflito.nome,
      mensagem:
        `O veículo ${conflito.nome} já está ` +
        "em outra escalação nesse período.",
    });
  }

  const marcadoresIntegrantes = dados.integrantesIds
    .map(() => "?")
    .join(", ");

  const conflitosIntegrantes = database
    .prepare(`
      SELECT DISTINCT
        formacao.id AS formacaoId,
        funcionario.nome
      FROM integrantes_formacao integrante

      INNER JOIN formacoes_equipe formacao
        ON formacao.id = integrante.formacao_id

      INNER JOIN funcionarios funcionario
        ON funcionario.id = integrante.funcionario_id

      WHERE integrante.funcionario_id IN (
        ${marcadoresIntegrantes}
      )
        AND formacao.id <> ?
        AND formacao.status_aprovacao <> 'REJEITADA'
        AND formacao.situacao_execucao <> 'CANCELADA'
        AND formacao.data_inicio <= ?
        AND COALESCE(
          formacao.data_fim,
          formacao.data_fim_prevista,
          '9999-12-31'
        ) >= ?
        AND NOT ${sqlFimRealNaTroca("formacao", "?")}
      ORDER BY funcionario.nome
    `)
    .all(
      ...dados.integrantesIds,
      ignorarId,
      dataFinal,
      dados.dataInicio,
      dados.dataInicio
    ) as unknown as {
      formacaoId: number;
      nome: string;
    }[];

  for (const conflito of conflitosIntegrantes) {
    conflitos.push({
      tipo: "FUNCIONARIO",
      formacaoId: conflito.formacaoId,
      nome: conflito.nome,
      mensagem:
        `${conflito.nome} já pertence a ` +
        "outra escalação nesse período.",
    });
  }

  if (dados.terceirizadosIds?.length) {
    const conflitosTerceirizados = database.prepare(`
      SELECT DISTINCT formacao.id AS formacaoId, terceiro.nome
      FROM terceirizados_formacao vinculo
      JOIN formacoes_equipe formacao ON formacao.id = vinculo.formacao_id
      JOIN terceirizados terceiro ON terceiro.id = vinculo.terceirizado_id
      WHERE vinculo.terceirizado_id IN (${dados.terceirizadosIds.map(() => "?").join(",")})
        AND formacao.id <> ? AND formacao.status_aprovacao <> 'REJEITADA'
        AND formacao.situacao_execucao <> 'CANCELADA'
        AND formacao.data_inicio <= ?
        AND COALESCE(formacao.data_fim, formacao.data_fim_prevista, '9999-12-31') >= ?
        AND NOT ${sqlFimRealNaTroca("formacao", "?")}
    `).all(...dados.terceirizadosIds, ignorarId, dataFinal, dados.dataInicio, dados.dataInicio) as unknown as {formacaoId: number; nome: string}[];
    conflitosTerceirizados.forEach((conflito) => conflitos.push({
      tipo: "TERCEIRIZADO", ...conflito,
      mensagem: `${conflito.nome} já pertence a outra escalação nesse período.`,
    }));
  }

  return conflitos;
}

function registrarHistorico(
  formacaoId: number,
  tipo: string,
  descricao: string,
  dadosAnteriores: unknown,
  dadosNovos: unknown,
  usuarioId?: number | null,
  usuarioNome?: string | null
): void {
  database
    .prepare(`
      INSERT INTO historico_formacoes_equipe (
        formacao_id,
        tipo,
        descricao,
        dados_anteriores_json,
        dados_novos_json,
        usuario_id,
        usuario_nome
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      formacaoId,
      tipo,
      descricao,
      dadosAnteriores === null
        ? null
        : JSON.stringify(dadosAnteriores),
      dadosNovos === null
        ? null
        : JSON.stringify(dadosNovos),
      usuarioId ?? null,
      textoOpcional(
        usuarioNome,
        150,
        "O nome do usuário"
      )
    );
}

function salvarVeiculosFormacao(
  formacaoId: number,
  veiculosIds: number[]
): void {
  database
    .prepare(`
      DELETE FROM veiculos_formacao
      WHERE formacao_id = ?
    `)
    .run(formacaoId);

  const inserir = database.prepare(`
    INSERT INTO veiculos_formacao (
      formacao_id,
      veiculo_id,
      principal
    )
    VALUES (?, ?, ?)
  `);

  veiculosIds.forEach((veiculoId, indice) => {
    inserir.run(
      formacaoId,
      veiculoId,
      indice === 0 ? 1 : 0
    );
  });
}

function salvarIntegrantesFormacao(
  formacaoId: number,
  integrantesIds: number[]
): void {
  database
    .prepare(`
      DELETE FROM integrantes_formacao
      WHERE formacao_id = ?
    `)
    .run(formacaoId);

  const inserir = database.prepare(`
    INSERT INTO integrantes_formacao (
      formacao_id,
      funcionario_id
    )
    VALUES (?, ?)
  `);

  for (const funcionarioId of integrantesIds) {
    inserir.run(formacaoId, funcionarioId);
  }
}

export function cadastrarFormacao(
  dados: NovaFormacao
): FormacaoEquipe {
  validarId(dados.equipeId, "A equipe");
  const tipoExecucao = validarExecucao(dados.tipoExecucao ?? "MONTAGEM_INSTALACAO");
  const entrega = dadosEntrega(tipoExecucao, dados.modalidadeEntrega, dados.operadorEntrega);

  const obras = validarObras(dados.obras ?? [{
    servico: dados.servico || "Serviço não informado",
    contratante: dados.contratante || "Não informado",
    localizacaoNome: dados.localizacaoNome,
    localizacaoUrl: dados.localizacaoUrl,
    dataInicio: dados.dataInicio,
    dataFimPrevista: dados.dataFimPrevista ?? dados.dataFim ?? dados.dataInicio,
  }]);
  const periodo = periodoDasObras(obras);
  if (obras.some((obra) => obra.id !== undefined)) {
    throw new Error("Uma nova escalação não pode reutilizar identificadores de obras existentes.");
  }

  const {veiculosIds,integrantesIds,liderId,equipeTerceirizada,veiculoTerceirizado}=normalizarRecursos(dados, tipoExecucao);
  const terceirizadosIds = validarTerceirizados(dados.terceirizadosIds ?? []);
  const dataFimPrevista = periodo.dataFimPrevista;

  validarPeriodo(periodo.dataInicio, dataFimPrevista);

  const servico = textoOpcional(
    obras[0].servico,
    150,
    "O serviço"
  );
  const contratante = textoOpcional(
    obras[0].contratante,
    200,
    "O contratante"
  );
  const localizacaoNome = textoOpcional(
    obras[0].localizacaoNome,
    200,
    "O nome da localização"
  );
  const localizacaoUrl = textoOpcional(
    obras[0].localizacaoUrl,
    1000,
    "O link da localização", false
  );
  const observacoes = textoOpcional(
    dados.observacoes,
    2000,
    "As observações"
  );

  validarLocalizacaoUrl(localizacaoUrl);

  const planejamento: DadosPlanejamento = {
    equipeId: dados.equipeId,
    veiculosIds,
    liderId,
    dataInicio: periodo.dataInicio,
    dataFimPrevista,
    integrantesIds,
    terceirizadosIds,
  };

  validarCadastros(planejamento);

  const conflitos =
    verificarConflitosFormacao(planejamento);

  if (
    conflitos.length > 0 &&
    (dados.confirmarConflitos !== true || envolveEquipeExtra(obras, conflitos))
  ) {
    throw new ConflitoFormacaoError(conflitos);
  }

  database.exec("BEGIN IMMEDIATE");

  try {
    const resultado = database
      .prepare(`
        INSERT INTO formacoes_equipe (
          equipe_terceirizada, veiculo_terceirizado,
          equipe_id,
          veiculo_id,
          lider_id,
          data_inicio,
          data_fim_prevista,
          data_fim,
          servico,
          contratante,
          localizacao_nome,
          localizacao_url,
          observacoes,
          status_aprovacao,
          situacao_execucao,
          criado_em,
          atualizado_em
        )
        VALUES (
          ?, ?, ?, ?, ?, ?, ?, NULL,
          ?, ?, ?, ?, ?,
          ?,
          'PLANEJADA',
          CURRENT_TIMESTAMP,
          strftime('%Y-%m-%d %H:%M:%f', 'now')
        )
      `)
      .run(
        equipeTerceirizada ? 1 : 0, veiculoTerceirizado ? 1 : 0,
        dados.equipeId,
        veiculosIds[0] ?? null,
        liderId,
        periodo.dataInicio,
        dataFimPrevista,
        servico,
        contratante,
        localizacaoNome,
        localizacaoUrl,
        observacoes,
        dados.rascunho === true ? "RASCUNHO" : "LIBERADA"
      );

    const formacaoId = Number(
      resultado.lastInsertRowid
    );
    database.prepare("UPDATE formacoes_equipe SET tipo_execucao=?, modalidade_entrega=?, operador_entrega=? WHERE id=?")
      .run(tipoExecucao, entrega.modalidadeEntrega, entrega.operadorEntrega, formacaoId);

    salvarVeiculosFormacao(
      formacaoId,
      veiculosIds
    );
    salvarIntegrantesFormacao(
      formacaoId,
      integrantesIds
    );
    salvarTerceirizadosFormacao(formacaoId, terceirizadosIds);
    salvarObrasFormacao(formacaoId, obras);

    registrarHistorico(
      formacaoId,
      "CRIACAO",
      conflitos.length > 0
        ? "Escalação criada com conflitos confirmados."
        : "Escalação criada.",
      null,
      {
        tipoExecucao, ...entrega,
        ...planejamento,
        equipeTerceirizada, veiculoTerceirizado,
        servico,
        contratante,
        localizacaoNome,
        localizacaoUrl,
        observacoes,
        obras,
        conflitosConfirmados: conflitos,
      },
      dados.usuarioId,
      dados.usuarioNome
    );

    database.exec("COMMIT");

    return buscarFormacaoPorId(formacaoId)!;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function buscarFormacaoPorId(
  id: number
): FormacaoEquipe | undefined {
  const formacao = database
    .prepare(`
      SELECT
        formacao.id,
        formacao.tipo_execucao AS tipoExecucao, formacao.modalidade_entrega AS modalidadeEntrega, formacao.operador_entrega AS operadorEntrega,
        formacao.equipe_id AS equipeId,
        COALESCE(
          NULLIF(
            TRIM(formacao.servico),
            ''
          ),
          equipe.nome
        ) AS equipeNome,
        formacao.veiculo_id AS veiculoId,
        COALESCE(veiculo.placa, CASE WHEN formacao.veiculo_terceirizado=1 THEN 'Veículo terceirizado' ELSE 'Sem veículo registrado' END) AS veiculoPlaca,
        formacao.equipe_terceirizada AS equipeTerceirizada, formacao.veiculo_terceirizado AS veiculoTerceirizado,
        formacao.lider_id AS liderId,
        COALESCE(lider.nome, CASE WHEN formacao.equipe_terceirizada=1 THEN 'Equipe terceirizada' ELSE 'Sem líder interno' END) AS liderNome,
        formacao.data_inicio AS dataInicio,
        formacao.data_fim_prevista AS dataFimPrevista,
        formacao.data_fim AS dataFim,
        formacao.servico,
        formacao.contratante,
        formacao.localizacao_nome AS localizacaoNome,
        formacao.localizacao_url AS localizacaoUrl,
        formacao.observacoes,
        formacao.status_aprovacao AS statusAprovacao,
        formacao.situacao_execucao AS situacaoExecucao,
        formacao.motivo_rejeicao AS motivoRejeicao,
        formacao.aprovado_em AS aprovadoEm,
        formacao.criado_em AS criadoEm,
        formacao.atualizado_em AS atualizadoEm
      FROM formacoes_equipe formacao

      INNER JOIN equipes equipe
        ON equipe.id = formacao.equipe_id

      LEFT JOIN veiculos veiculo
        ON veiculo.id = formacao.veiculo_id

      LEFT JOIN funcionarios lider
        ON lider.id = formacao.lider_id

      WHERE formacao.id = ?
    `)
    .get(id) as Omit<
      FormacaoEquipe,
      "veiculos" | "integrantes"
    > | undefined;

  if (!formacao) {
    return undefined;
  }

  const veiculos = database
    .prepare(`
      SELECT
        veiculo.id,
        veiculo.placa,
        veiculo.descricao,
        vinculo.principal
      FROM veiculos_formacao vinculo

      INNER JOIN veiculos veiculo
        ON veiculo.id = vinculo.veiculo_id

      WHERE vinculo.formacao_id = ?
      ORDER BY
        vinculo.principal DESC,
        veiculo.placa
    `)
    .all(id) as unknown as {
      id: number;
      placa: string;
      descricao: string | null;
      principal: number;
    }[];

  const integrantes = database
    .prepare(`
      SELECT
        funcionario.id,
        funcionario.nome,
        funcionario.numero_folha AS numeroFolha
      FROM integrantes_formacao integrante

      INNER JOIN funcionarios funcionario
        ON funcionario.id = integrante.funcionario_id

      WHERE integrante.formacao_id = ?
      ORDER BY funcionario.nome
    `)
    .all(id) as unknown as IntegranteFormacao[];

  const terceirizados = database.prepare(`
    SELECT terceiro.id, terceiro.nome FROM terceirizados_formacao vinculo
    JOIN terceirizados terceiro ON terceiro.id = vinculo.terceirizado_id
    WHERE vinculo.formacao_id = ? ORDER BY terceiro.nome
  `).all(id) as unknown as { id: number; nome: string }[];

  const obras = database.prepare(`
    SELECT o.id, o.ordem, o.nome, o.servico, o.contratante,
      o.equipe_extra AS equipeExtra, o.obra_planejada_id AS obraPlanejadaId, o.obra_planejada_versao AS obraPlanejadaVersao,
      p.situacao AS planejamentoSituacao, p.versao AS planejamentoVersaoAtual, p.fluxo_gerenciado AS fluxoGerenciado,
      o.localizacao_nome AS localizacaoNome,
      o.localizacao_url AS localizacaoUrl,
      o.observacoes, o.concluida, o.reescala_obra_id AS reescalaObraId,
      o.resultado_etapa AS resultadoEtapa, o.material_entregue AS materialEntregue,
      o.observacao_etapa AS observacaoEtapa, o.entrega_origem_obra_id AS entregaOrigemObraId,
      o.data_inicio AS dataInicio,
      o.data_fim_prevista AS dataFimPrevista,
      o.servicos_json AS servicosJson
    FROM obras_formacao o LEFT JOIN obras_planejadas p ON p.id = o.obra_planejada_id
    WHERE o.formacao_id = ? ORDER BY o.ordem
  `).all(id) as unknown as (ObraFormacao & { servicosJson: string | null })[];

  return {
    ...formacao,
    rastreamento: aplicabilidadeRastreamento({ ...formacao, integrantes }),
    equipeTerceirizada: Boolean(formacao.equipeTerceirizada),
    veiculoTerceirizado: Boolean(formacao.veiculoTerceirizado),
    revisaoObras: createHash("sha256").update(JSON.stringify({
      historico: database.prepare("SELECT MAX(id) AS id FROM historico_formacoes_equipe WHERE formacao_id=?").get(id)?.id,
      tipoExecucao: formacao.tipoExecucao, modalidadeEntrega: formacao.modalidadeEntrega,
      operadorEntrega: formacao.operadorEntrega, statusAprovacao: formacao.statusAprovacao,
      situacaoExecucao: formacao.situacaoExecucao, equipeId: formacao.equipeId,
      dataInicio:formacao.dataInicio,dataFim:formacao.dataFim,dataFimPrevista:formacao.dataFimPrevista,
      liderId: formacao.liderId, veiculoId: formacao.veiculoId,
      equipeTerceirizada: formacao.equipeTerceirizada, veiculoTerceirizado: formacao.veiculoTerceirizado,
      integrantes, terceirizados, veiculos, observacoes: formacao.observacoes,
      obras: obras.map((obra) => [
      obra.id, obra.ordem, Boolean(obra.concluida), obra.nome, obra.servico, obra.servicosJson,
      obra.contratante, obra.obraPlanejadaId, obra.reescalaObraId, Boolean(obra.equipeExtra),
      obra.resultadoEtapa, obra.materialEntregue, obra.observacaoEtapa, obra.entregaOrigemObraId, obra.planejamentoVersaoAtual,
      obra.dataInicio, obra.dataFimPrevista, obra.localizacaoNome, obra.localizacaoUrl, obra.observacoes,
      ]),
    })).digest("hex"),
    veiculos: veiculos.map((veiculo) => ({
      ...veiculo,
      principal: Boolean(veiculo.principal),
    })),
    integrantes,
    terceirizados,
    obras: obras.map(({ servicosJson, ...obra }) => ({
      ...obra,
      fluxoGerenciado: Boolean(obra.fluxoGerenciado),
      reescalacoes: listarTentativasReescala(obra.id),
      equipeExtra: Boolean(obra.equipeExtra),
      concluida: obra.resultadoEtapa ? obra.resultadoEtapa === "COMPLETA" : Boolean(obra.concluida),
      servicos: servicosJson ? JSON.parse(servicosJson) as ServicoObra[] : undefined,
    })),
  };
}

export function listarFormacoes(): FormacaoEquipe[] {
  const ids = database
    .prepare(`
      SELECT id
      FROM formacoes_equipe
      ORDER BY criado_em DESC, id DESC
    `)
    .all() as unknown as { id: number }[];

  return ids
    .map((registro) =>
      buscarFormacaoPorId(registro.id)
    )
    .filter(
      (formacao): formacao is FormacaoEquipe =>
        formacao !== undefined
    );
}

export function listarFormacoesAtivasNaData(
  data: string
): FormacaoEquipe[] {
  if (!dataIsoValida(data)) {
    throw new Error(
      "A data deve estar no formato AAAA-MM-DD."
    );
  }

  const ids = database
    .prepare(`
      SELECT formacao.id
      FROM formacoes_equipe formacao
      WHERE data_inicio <= ?
        AND COALESCE(
          data_fim,
          '9999-12-31'
        ) >= ?
        AND situacao_execucao <> 'CANCELADA'
        AND status_aprovacao IN ('LIBERADA','APROVADA')
        AND veiculo_terceirizado = 0 AND veiculo_id IS NOT NULL
        AND (lider_id IS NOT NULL OR EXISTS (SELECT 1 FROM integrantes_formacao i WHERE i.formacao_id=formacao.id))
        AND NOT (${sqlVeiculoTransferido("formacao", "?")})
      ORDER BY data_inicio DESC, id DESC
    `)
    .all(data, data, data, data) as unknown as {
      id: number;
    }[];

  return ids
    .map((registro) =>
      buscarFormacaoPorId(registro.id)
    )
    .filter(
      (formacao): formacao is FormacaoEquipe =>
        formacao !== undefined
    );
}

export function atualizarFormacao(
  id: number,
  dados: AtualizacaoFormacao,
  tipoHistorico = "ALTERACAO"
): FormacaoEquipe {
  validarId(id, "A escalação");

  const atual = buscarFormacaoPorId(id);

  if (!atual) {
    throw new Error("Escalação não encontrada.");
  }

  if (dados.revisaoObras !== undefined && dados.revisaoObras !== atual.revisaoObras) throw new RevisaoFormacaoError(atual);

  if (atual.situacaoExecucao === "CONCLUIDA") {
    throw new Error(
      "Uma escalação concluída não pode ser alterada."
    );
  }

  if (atual.situacaoExecucao === "CANCELADA") {
    throw new Error(
      "Uma escalação cancelada não pode ser alterada."
    );
  }

  const equipeId = dados.equipeId ?? atual.equipeId;
  const tipoExecucao = validarExecucao(dados.tipoExecucao ?? atual.tipoExecucao);
  if (tipoExecucao !== atual.tipoExecucao) throw new Error("A etapa da escalação não pode ser trocada. Crie outra escalação vinculada.");
  const entrega = dadosEntrega(tipoExecucao, dados.modalidadeEntrega ?? atual.modalidadeEntrega, dados.operadorEntrega === undefined ? atual.operadorEntrega : dados.operadorEntrega);
  const {veiculosIds,integrantesIds,liderId,equipeTerceirizada,veiculoTerceirizado}=normalizarRecursos({
    equipeTerceirizada:dados.equipeTerceirizada ?? atual.equipeTerceirizada,
    veiculoTerceirizado:dados.veiculoTerceirizado ?? atual.veiculoTerceirizado,
    liderId:dados.equipeTerceirizada===true ? dados.liderId ?? null : dados.liderId === undefined ? atual.liderId : dados.liderId,
    veiculoId:dados.veiculoId,
    veiculosIds:dados.veiculosIds ?? (dados.veiculoId ? undefined : dados.veiculoTerceirizado===true ? [] : atual.veiculos.map(v=>v.id)),
    integrantesIds:dados.integrantesIds ?? atual.integrantes.map(p=>p.id),
  }, tipoExecucao);
  const terceirizadosIds = validarTerceirizados(
    dados.terceirizadosIds ?? atual.terceirizados.map((terceiro) => terceiro.id)
  );
  const obras = validarObras(dados.obras ?? atual.obras.map((obra, indice) => ({
    ...obra,
    ...(indice === 0 ? {
      servico: dados.servico ?? obra.servico,
      contratante: dados.contratante ?? obra.contratante,
      localizacaoNome: dados.localizacaoNome === undefined ? obra.localizacaoNome : dados.localizacaoNome,
      localizacaoUrl: dados.localizacaoUrl === undefined ? obra.localizacaoUrl : dados.localizacaoUrl,
      dataInicio: dados.dataInicio ?? obra.dataInicio,
      dataFimPrevista: dados.dataFimPrevista ?? obra.dataFimPrevista,
    } : {}),
  })));
  const { dataInicio, dataFimPrevista } = periodoDasObras(obras);

  validarId(equipeId, "A equipe");
  validarPeriodo(dataInicio, dataFimPrevista);

  const servico = textoOpcional(
    obras[0].servico,
    150,
    "O serviço"
  );
  const contratante = textoOpcional(
    obras[0].contratante,
    200,
    "O contratante"
  );
  const localizacaoNome = textoOpcional(
    obras[0].localizacaoNome,
    200,
    "O nome da localização"
  );
  const localizacaoUrl = textoOpcional(
    obras[0].localizacaoUrl,
    1000,
    "O link da localização", false
  );
  const observacoes = textoOpcional(
    dados.observacoes === undefined
      ? atual.observacoes
      : dados.observacoes,
    2000,
    "As observações"
  );

  validarLocalizacaoUrl(localizacaoUrl);

  const planejamento: DadosPlanejamento = {
    equipeId,
    veiculosIds,
    liderId,
    dataInicio,
    dataFimPrevista,
    integrantesIds,
    terceirizadosIds,
  };

  validarCadastros(planejamento);

  // Jornadas já salvas pertencem às pessoas e ao veículo originais.
  // Alterar essas referências reatribuiria horas históricas no relatório.
  const jornada = database.prepare(`
    SELECT MIN(data) AS primeiraData, COUNT(*) AS quantidade
    FROM jornadas_rastreador WHERE formacao_id = ?
  `).get(id) as { primeiraData: string | null; quantidade: number };
  const mesmosIds = (a: number[], b: number[]) =>
    a.length === b.length && a.every((valor) => b.includes(valor));
  if (jornada.quantidade > 0 && (
    liderId !== atual.liderId || equipeId !== atual.equipeId ||
    (veiculosIds[0] ?? null) !== atual.veiculoId ||
    equipeTerceirizada !== atual.equipeTerceirizada || veiculoTerceirizado !== atual.veiculoTerceirizado ||
    !mesmosIds(veiculosIds, atual.veiculos.map((veiculo) => veiculo.id)) ||
    !mesmosIds(integrantesIds, atual.integrantes.map((integrante) => integrante.id))
  )) {
    throw new Error("Esta escalação já possui jornadas. Mantenha as pessoas e os veículos para preservar os horários registrados; para outra equipe, crie uma nova escalação.");
  }
  if (jornada.primeiraData && dataInicio > jornada.primeiraData) {
    throw new Error("O início não pode ficar após uma jornada já registrada nesta escalação.");
  }
  if (dados.rascunho === true && atual.situacaoExecucao !== "PLANEJADA") {
    throw new Error("Uma escalação já iniciada não pode voltar a ser rascunho.");
  }

  const conflitos = verificarConflitosFormacao(
    planejamento,
    id
  );

  if (
    conflitos.length > 0 &&
    (dados.confirmarConflitos !== true || envolveEquipeExtra(obras, conflitos))
  ) {
    throw new ConflitoFormacaoError(conflitos);
  }

  database.exec("BEGIN IMMEDIATE");

  try {
    const vigente=buscarFormacaoPorId(id)!;
    if (vigente.revisaoObras!==atual.revisaoObras || dados.revisaoObras!==undefined && dados.revisaoObras!==vigente.revisaoObras) throw new RevisaoFormacaoError(vigente);
    database
      .prepare(`
        UPDATE formacoes_equipe
        SET
          equipe_terceirizada = ?, veiculo_terceirizado = ?,
          equipe_id = ?,
          veiculo_id = ?,
          lider_id = ?,
          data_inicio = ?,
          data_fim_prevista = ?,
          servico = ?,
          contratante = ?,
          localizacao_nome = ?,
          localizacao_url = ?,
          observacoes = ?,
          status_aprovacao = ?,
          aprovado_em = NULL,
          motivo_rejeicao = NULL,
          atualizado_em = strftime('%Y-%m-%d %H:%M:%f', 'now')
        WHERE id = ?
      `)
      .run(
        equipeTerceirizada ? 1 : 0, veiculoTerceirizado ? 1 : 0,
        equipeId,
        veiculosIds[0] ?? null,
        liderId,
        dataInicio,
        dataFimPrevista,
        servico,
        contratante,
        localizacaoNome,
        localizacaoUrl,
        observacoes,
        dados.rascunho === true ? "RASCUNHO" : "LIBERADA",
        id
      );

    database.prepare("UPDATE formacoes_equipe SET modalidade_entrega=?, operador_entrega=? WHERE id=?").run(entrega.modalidadeEntrega, entrega.operadorEntrega, id);
    salvarVeiculosFormacao(id, veiculosIds);
    salvarIntegrantesFormacao(id, integrantesIds);
    salvarTerceirizadosFormacao(id, terceirizadosIds);
    salvarObrasFormacao(id, obras, atual.statusAprovacao === "RASCUNHO");

    registrarHistorico(
      id,
      tipoHistorico,
      conflitos.length > 0
        ? "Escalação alterada com conflitos confirmados."
        : "Escalação alterada.",
      atual,
      {
        ...planejamento,
        equipeTerceirizada, veiculoTerceirizado,
        servico,
        contratante,
        localizacaoNome,
        localizacaoUrl,
        observacoes,
        obras,
        conflitosConfirmados: conflitos,
      },
      dados.usuarioId,
      dados.usuarioNome
    );

    database.exec("COMMIT");

    return buscarFormacaoPorId(id)!;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function alterarVeiculoFormacao(
  formacaoId: number,
  veiculoId: number
): FormacaoEquipe {
  return atualizarFormacao(formacaoId, {
    veiculoId,
    veiculosIds: [veiculoId],
  });
}

export function enviarFormacaoParaAprovacao(
  id: number,
  usuarioId?: number | null,
  usuarioNome?: string | null
): FormacaoEquipe {
  const atual = buscarFormacaoPorId(id);

  if (!atual) {
    throw new Error("Escalação não encontrada.");
  }

  if (atual.situacaoExecucao !== "CANCELADA" && (atual.tipoExecucao === "ENTREGA" || atual.obras.some(o => o.fluxoGerenciado))) throw new Error("Entregas e montagens operacionais não utilizam Aprovações. Salve a etapa pelo Planejamento.");

  if (atual.situacaoExecucao === "CANCELADA") {
    throw new Error(
      "Uma escalação cancelada não pode ser enviada para aprovação."
    );
  }

  if (
    atual.statusAprovacao !== "RASCUNHO" &&
    atual.statusAprovacao !== "REJEITADA"
  ) {
    throw new Error(
      "Somente rascunhos ou escalações rejeitadas podem ser enviados para aprovação."
    );
  }

  database.exec("BEGIN");

  try {
    database
      .prepare(`
        UPDATE formacoes_equipe
        SET
          status_aprovacao = 'AGUARDANDO_APROVACAO',
          motivo_rejeicao = NULL,
          aprovado_em = NULL,
          atualizado_em = strftime('%Y-%m-%d %H:%M:%f', 'now')
        WHERE id = ?
      `)
      .run(id);

    registrarHistorico(
      id,
      "ENVIO_APROVACAO",
      "Escalação enviada para aprovação.",
      { statusAprovacao: atual.statusAprovacao },
      { statusAprovacao: "AGUARDANDO_APROVACAO" },
      usuarioId,
      usuarioNome
    );

    database.exec("COMMIT");
    return buscarFormacaoPorId(id)!;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function aprovarFormacao(
  id: number,
  usuarioId?: number | null,
  usuarioNome?: string | null
): FormacaoEquipe {
  const atual = buscarFormacaoPorId(id);

  if (!atual) {
    throw new Error("Escalação não encontrada.");
  }

  if (atual.situacaoExecucao !== "CANCELADA" && (atual.tipoExecucao === "ENTREGA" || atual.obras.some(o => o.fluxoGerenciado))) throw new Error("Entregas e montagens operacionais não utilizam Aprovações. Salve a etapa pelo Planejamento.");

  if (atual.situacaoExecucao === "CANCELADA") {
    throw new Error(
      "Uma escalação cancelada não pode ser aprovada."
    );
  }

  if (
    atual.statusAprovacao !== "AGUARDANDO_APROVACAO"
  ) {
    throw new Error(
      "A escalação precisa estar aguardando aprovação."
    );
  }

  database.exec("BEGIN");

  try {
    database
      .prepare(`
        UPDATE formacoes_equipe
        SET
          status_aprovacao = 'APROVADA',
          motivo_rejeicao = NULL,
          aprovado_em = CURRENT_TIMESTAMP,
          atualizado_em = strftime('%Y-%m-%d %H:%M:%f', 'now')
        WHERE id = ?
      `)
      .run(id);

    registrarHistorico(
      id,
      "APROVACAO",
      "Escalação aprovada.",
      { statusAprovacao: atual.statusAprovacao },
      { statusAprovacao: "APROVADA" },
      usuarioId,
      usuarioNome
    );

    database.exec("COMMIT");
    return buscarFormacaoPorId(id)!;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function rejeitarFormacao(
  id: number,
  motivoInformado: string,
  usuarioId?: number | null,
  usuarioNome?: string | null
): FormacaoEquipe {
  const atual = buscarFormacaoPorId(id);

  if (!atual) {
    throw new Error("Escalação não encontrada.");
  }

  if (atual.situacaoExecucao !== "CANCELADA" && (atual.tipoExecucao === "ENTREGA" || atual.obras.some(o => o.fluxoGerenciado))) throw new Error("Entregas e montagens operacionais não utilizam Aprovações. Salve a etapa pelo Planejamento.");

  if (
    atual.statusAprovacao !== "AGUARDANDO_APROVACAO"
  ) {
    throw new Error(
      "A escalação precisa estar aguardando aprovação."
    );
  }

  const motivo = textoOpcional(
    motivoInformado,
    1000,
    "O motivo da rejeição"
  );

  if (!motivo) {
    throw new Error(
      "Informe o motivo da rejeição."
    );
  }

  database.exec("BEGIN");

  try {
    database
      .prepare(`
        UPDATE formacoes_equipe
        SET
          status_aprovacao = 'REJEITADA',
          motivo_rejeicao = ?,
          aprovado_em = NULL,
          atualizado_em = strftime('%Y-%m-%d %H:%M:%f', 'now')
        WHERE id = ?
      `)
      .run(motivo, id);

    registrarHistorico(
      id,
      "REJEICAO",
      "Escalação rejeitada.",
      { statusAprovacao: atual.statusAprovacao },
      {
        statusAprovacao: "REJEITADA",
        motivo,
      },
      usuarioId,
      usuarioNome
    );

    database.exec("COMMIT");
    return buscarFormacaoPorId(id)!;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function alterarSituacaoFormacao(
  id: number,
  situacao: SituacaoExecucaoFormacao,
  usuarioId?: number | null,
  usuarioNome?: string | null,
  revisaoObras?: unknown
): FormacaoEquipe {
  const situacoesValidas: SituacaoExecucaoFormacao[] = [
    "PLANEJADA",
    "EM_ANDAMENTO",
    "PAUSADA",
    "CANCELADA",
  ];

  if (!situacoesValidas.includes(situacao)) {
    throw new Error(
      "A situação operacional informada é inválida."
    );
  }

  const atual = buscarFormacaoPorId(id);

  if (!atual) {
    throw new Error("Escalação não encontrada.");
  }

  if (atual.situacaoExecucao === "CONCLUIDA") {
    throw new Error(
      "Uma escalação concluída não pode mudar de situação."
    );
  }

  if (
    situacao === "EM_ANDAMENTO" &&
    !["LIBERADA", "APROVADA"].includes(atual.statusAprovacao)
  ) {
    throw new Error(
      "Salve a escalação antes de iniciar o serviço."
    );
  }

  if (atual.situacaoExecucao === "CANCELADA") throw new Error("Uma escalação cancelada não pode mudar de situação.");

  database.exec("BEGIN IMMEDIATE");

  try {
    const vigente = buscarFormacaoPorId(id)!;
    if ((revisaoObras !== undefined && revisaoObras !== vigente.revisaoObras) || atual.revisaoObras !== vigente.revisaoObras) throw new PendenciasEncerramentoError("CONFIRMACAO_OBRAS_DESATUALIZADA", vigente);
    if (["CONCLUIDA","CANCELADA"].includes(vigente.situacaoExecucao)) throw new Error("A escalação já foi encerrada ou cancelada. Recarregue.");
    if (situacao !== "CANCELADA") for (const obra of vigente.obras) validarEtapaExistente(obra.obraPlanejadaId ?? null, vigente.tipoExecucao, id);
    database
      .prepare(`
        UPDATE formacoes_equipe
        SET
          situacao_execucao = ?,
          atualizado_em = strftime('%Y-%m-%d %H:%M:%f', 'now')
        WHERE id = ?
      `)
      .run(situacao, id);

    registrarHistorico(
      id,
      "SITUACAO_EXECUCAO",
      `Situação alterada para ${situacao}.`,
      { situacaoExecucao: atual.situacaoExecucao },
      { situacaoExecucao: situacao },
      usuarioId,
      usuarioNome
    );

    database.exec("COMMIT");
    return buscarFormacaoPorId(id)!;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function alterarPrevisaoTermino(
  id: number,
  dataFimPrevista: string,
  usuarioId?: number | null,
  usuarioNome?: string | null,
  confirmarConflitos = false
): FormacaoEquipe {
  const atual = buscarFormacaoPorId(id);

  if (!atual) {
    throw new Error("Escalação não encontrada.");
  }

  if (
    atual.situacaoExecucao === "CONCLUIDA" ||
    atual.situacaoExecucao === "CANCELADA"
  ) {
    throw new Error(
      "Não é possível alterar a previsão desta escalação."
    );
  }

  validarPeriodo(atual.dataInicio, dataFimPrevista);

  const ultimoIndice = atual.obras.findIndex(
    (obra) => obra.dataFimPrevista === atual.dataFimPrevista
  );
  const obraFinal = atual.obras[ultimoIndice];
  if (!obraFinal || dataFimPrevista < obraFinal.dataInicio) {
    throw new Error("A previsão não pode anteceder o início da última obra.");
  }
  if (atual.obras.some((obra, indice) =>
    indice !== ultimoIndice && obra.dataFimPrevista > dataFimPrevista)) {
    throw new Error("Outra obra está prevista para terminar após essa data.");
  }

  return atualizarFormacao(id, {
    obras: atual.obras.map((obra, indice) => ({ ...obra,
      dataFimPrevista: indice === ultimoIndice ? dataFimPrevista : obra.dataFimPrevista,
    })),
    rascunho: atual.statusAprovacao === "RASCUNHO", confirmarConflitos, usuarioId, usuarioNome,
  }, "ALTERACAO_PREVISAO");
}

export class PendenciasEncerramentoError extends Error {
  constructor(public codigo: "OBRAS_PENDENTES" | "CONFIRMACAO_OBRAS_DESATUALIZADA", public formacao: FormacaoEquipe) {
    super(codigo === "OBRAS_PENDENTES"
      ? "Confirme o encerramento com obras não concluídas."
      : "As obras foram alteradas. Revise a situação atual e confirme novamente.");
  }
}

export class RevisaoFormacaoError extends Error {
  codigo = "REVISAO_FORMACAO_DESATUALIZADA";
  constructor(public formacao: FormacaoEquipe) {
    super("A escalação mudou desde que o formulário foi aberto. Seus dados digitados foram preservados. Compare com a versão atual antes de editar novamente.");
  }
}

export function encerrarFormacao(
  id: number,
  dataFim: string,
  usuarioId?: number | null,
  usuarioNome?: string | null,
  confirmacao: { confirmarPendencias?: unknown; revisaoObras?: unknown } = {}
): boolean {
  if (!dataIsoValida(dataFim)) {
    throw new Error(
      "A data final deve estar no formato AAAA-MM-DD."
    );
  }

  database.exec("SAVEPOINT encerramento");
  try {
    const atual = buscarFormacaoPorId(id);

    if (!atual) {
      throw new Error("Formação não encontrada.");
    }

    if (atual.situacaoExecucao === "CANCELADA") {
      throw new Error(
        "Uma escalação cancelada não pode ser concluída."
      );
    }

    if (atual.situacaoExecucao === "CONCLUIDA") {
      if (atual.dataFim === dataFim) { database.exec("RELEASE encerramento"); return true; }
      throw new Error("Esta escalação já foi concluída. A data final não pode ser alterada.");
    }

    if (dataFim < atual.dataInicio) {
      throw new Error(
        "A data final não pode ser anterior à data inicial."
      );
    }

    const jornada = database
      .prepare(`
        SELECT MAX(jornada.data) AS ultimaJornada
        FROM jornadas_rastreador jornada
        WHERE jornada.formacao_id = ?
          AND (
            jornada.origem <> 'KHRONOS'
            OR jornada.conferido = 1
            OR EXISTS (
              SELECT 1 FROM ajustes_rastreador_funcionario ajuste
              WHERE ajuste.jornada_rastreador_id = jornada.id
            )
          )
      `)
      .get(id) as {
        ultimaJornada: string | null;
      };

    if (
      jornada.ultimaJornada &&
      dataFim < jornada.ultimaJornada
    ) {
      throw new Error(
        `Existem jornadas manuais, conferidas ou com ajustes até ${jornada.ultimaJornada.split("-").reverse().join("/")}. Revise esses registros no Rastreador antes de concluir.`
      );
    }

    if (confirmacao.confirmarPendencias === true && confirmacao.revisaoObras !== atual.revisaoObras) {
      throw new PendenciasEncerramentoError("CONFIRMACAO_OBRAS_DESATUALIZADA", atual);
    }
    const gerenciada = atual.tipoExecucao === "ENTREGA" || atual.obras.some(o => o.obraPlanejadaId && buscarObraPlanejada(o.obraPlanejadaId)?.fluxoGerenciado);
    if (gerenciada) {
      if (confirmacao.revisaoObras !== atual.revisaoObras) throw new PendenciasEncerramentoError("CONFIRMACAO_OBRAS_DESATUALIZADA", atual);
      for (const obra of atual.obras) {
        const fluxo = validarEtapaExistente(obra.obraPlanejadaId ?? null, atual.tipoExecucao, id);
        if ((fluxo || atual.tipoExecucao === "ENTREGA") && !obra.resultadoEtapa) throw new Error("Informe o resultado real de cada obra antes de encerrar a etapa.");
      }
    }
    if (atual.obras.some((obra) => !obra.concluida) && confirmacao.confirmarPendencias !== true) {
      throw new PendenciasEncerramentoError("OBRAS_PENDENTES", atual);
    }
    const origens = atual.obras.filter(o => o.concluida && o.reescalaObraId).map(o => raizReescala(o.reescalaObraId!));
    if (new Set(origens).size !== origens.length || origens.some(origem => pendenciaAtendida(origem, id))) {
      throw new Error("Esta pendência já foi atendida por outra escalação. Recarregue o planejamento.");
    }
    if (!["LIBERADA", "APROVADA"].includes(atual.statusAprovacao)) {
      throw new Error("Salve a escalação antes de concluí-la.");
    }
    const resultado = database
      .prepare(`
        UPDATE formacoes_equipe
        SET
          data_fim = ?,
          situacao_execucao = 'CONCLUIDA',
          atualizado_em = strftime('%Y-%m-%d %H:%M:%f', 'now')
        WHERE id = ?
      `)
      .run(dataFim, id);
    for (const obra of atual.obras) {
      if (obra.obraPlanejadaId && buscarObraPlanejada(obra.obraPlanejadaId)?.fluxoGerenciado) {
        const fluxo = fluxoDaObra(obra.obraPlanejadaId);
        database.prepare(`INSERT INTO historico_obras_planejadas (obra_planejada_id,tipo,descricao,dados_novos_json)
          VALUES (?,'ETAPA_CONCLUIDA',?,?)`).run(obra.obraPlanejadaId,
          `${atual.tipoExecucao}: ${obra.resultadoEtapa}. Situação da obra: ${fluxo.situacaoGeral}.`,
          JSON.stringify({ formacaoId: id, obraId: obra.id, resultado: obra.resultadoEtapa, situacaoGeral: fluxo.situacaoGeral }));
      }
    }

    registrarHistorico(
      id,
      "CONCLUSAO",
      "Escalação concluída.",
      {
        dataFim: atual.dataFim,
        situacaoExecucao: atual.situacaoExecucao,
        obras: atual.obras.map(({ id, concluida }) => ({ id, concluida })),
      },
      {
        dataFim,
        situacaoExecucao: "CONCLUIDA",
        obras: atual.obras.map(({ id, concluida }) => ({ id, concluida })),
      },
      usuarioId,
      usuarioNome
    );

    database.exec("RELEASE encerramento");
    return Number(resultado.changes) > 0;
  } catch (error) {
    database.exec("ROLLBACK TO encerramento; RELEASE encerramento");
    throw error;
  }
}

export function prorrogarFormacao(
  id: number,
  dataFimPrevista: string,
  confirmarConflitos = false
): FormacaoEquipe {
  const atual = buscarFormacaoPorId(id);
  if (!atual) throw new Error("Escalação não encontrada.");
  validarPeriodo(atual.dataInicio, dataFimPrevista);
  if (atual.dataFimPrevista && dataFimPrevista <= atual.dataFimPrevista) {
    throw new Error("Para prorrogar, informe uma data posterior à previsão atual.");
  }
  return atualizarFormacao(id, {
    obras: atual.obras.map((obra) => ({ ...obra,
      dataFimPrevista: obra.dataFimPrevista === atual.dataFimPrevista ? dataFimPrevista : obra.dataFimPrevista,
    })),
    rascunho: atual.statusAprovacao === "RASCUNHO",
    confirmarConflitos,
  }, "PRORROGACAO");
}

export function listarHistoricoFormacao(
  formacaoId: number
): HistoricoFormacao[] {
  validarId(formacaoId, "A escalação");

  return database
    .prepare(`
      SELECT
        id,
        formacao_id AS formacaoId,
        tipo,
        descricao,
        dados_anteriores_json AS dadosAnterioresJson,
        dados_novos_json AS dadosNovosJson,
        usuario_id AS usuarioId,
        usuario_nome AS usuarioNome,
        criado_em AS criadoEm
      FROM historico_formacoes_equipe
      WHERE formacao_id = ?
      ORDER BY id DESC
    `)
    .all(formacaoId) as unknown as HistoricoFormacao[];
}

export function excluirFormacao(id: number): boolean {
  validarId(id, "O identificador da formação");

  const atual = buscarFormacaoPorId(id);

  if (!atual) {
    throw new Error("Formação não encontrada.");
  }

  if (atual.statusAprovacao !== "RASCUNHO") {
    throw new Error(
      "Somente uma escalação em rascunho pode ser excluída."
    );
  }

  const possuiJornadas = database
    .prepare(`
      SELECT id
      FROM jornadas_rastreador
      WHERE formacao_id = ?
      LIMIT 1
    `)
    .get(id);

  if (possuiJornadas) {
    throw new Error(
      "Esta escalação possui jornadas do rastreador e não pode ser excluída."
    );
  }

  const resultado = database
    .prepare(`
      DELETE FROM formacoes_equipe
      WHERE id = ?
    `)
    .run(id);

  return Number(resultado.changes) > 0;
}

function validarObras(obras: NovaObraFormacao[]): NovaObraFormacao[] {
  if (!Array.isArray(obras) || obras.length === 0) {
    throw new Error("Inclua pelo menos uma obra na escalação.");
  }
  if (obras.length > 15) {
    throw new Error("Uma escalação pode ter no máximo 15 obras.");
  }

  const resultado = obras.map((obra, indice) => {
    if (!obra || typeof obra !== "object") {
      throw new Error(`A obra ${indice + 1} é inválida.`);
    }
    if (obra.id !== undefined) validarId(obra.id, `O identificador da obra ${indice + 1}`);
    const existente = obra.id === undefined ? undefined : database.prepare(`SELECT obra_planejada_id AS obraPlanejadaId,
      obra_planejada_versao AS obraPlanejadaVersao, nome, concluida, resultado_etapa AS resultadoEtapa FROM obras_formacao WHERE id = ?`).get(obra.id) as unknown as
      { obraPlanejadaId: number | null; obraPlanejadaVersao: number | null; nome: string | null; concluida: number; resultadoEtapa: ResultadoEtapa | null } | undefined;
    let obraPlanejadaId = obra.obraPlanejadaId === undefined ? existente?.obraPlanejadaId ?? null : obra.obraPlanejadaId;
    let obraPlanejadaVersao = existente?.obraPlanejadaVersao ?? null;
    if (obra.reescalaObraId != null) {
      validarId(obra.reescalaObraId, "A origem da reescalação");
      const origem = database.prepare(`SELECT obra_planejada_id AS planejamentoId, obra_planejada_versao AS versao
        FROM obras_formacao WHERE id=?`).get(obra.reescalaObraId) as { planejamentoId: number | null; versao: number | null } | undefined;
      if (!origem || (obraPlanejadaId != null && obraPlanejadaId !== origem.planejamentoId)) {
        throw new Error("Origem da reescalação inválida. Recarregue o planejamento.");
      }
      obraPlanejadaId = origem.planejamentoId;
      obraPlanejadaVersao = origem.versao;
    }
    let nome = textoOpcional(obra.nome === undefined ? existente?.nome : obra.nome, 200, "O nome da obra");
    if (existente?.resultadoEtapa && obraPlanejadaId !== existente.obraPlanejadaId) throw new Error("Obra com resultado registrado deve preservar a origem. Para outra obra, crie uma nova etapa.");
    if (existente?.concluida && obraPlanejadaId !== existente.obraPlanejadaId) {
      throw new Error("Desmarque a conclusão da obra antes de trocar seu vínculo com o planejamento.");
    }
    if (obraPlanejadaId !== null) {
      validarId(obraPlanejadaId, "A obra planejada");
      const planejada = buscarObraPlanejada(obraPlanejadaId);
      if (!planejada) throw new Error("Obra planejada não encontrada.");
      if (existente?.obraPlanejadaId !== obraPlanejadaId && obra.reescalaObraId == null) {
        if (planejada.situacao === "CANCELADA") throw new Error("Uma obra planejada cancelada não pode receber novos vínculos.");
        if (obra.obraPlanejadaVersao !== planejada.versao) {
          throw new Error("A obra planejada foi alterada. Selecione-a novamente para carregar os dados atuais.");
        }
        obraPlanejadaVersao = planejada.versao;
        nome ??= planejada.nome;
      }
    } else obraPlanejadaVersao = null;
    validarPeriodo(obra.dataInicio, obra.dataFimPrevista);
    if (!obra.dataFimPrevista) {
      throw new Error(`Informe o término previsto da obra ${indice + 1}.`);
    }
    let servicos: ServicoObra[] | undefined;
    if (obra.servicos !== undefined) {
      if (!Array.isArray(obra.servicos) || !obra.servicos.length || obra.servicos.length > 12) {
        throw new Error(`Selecione de 1 a 12 serviços na obra ${indice + 1}.`);
      }
      servicos = obra.servicos.map((item) => {
        const nome = textoOpcional(item?.nome, 150, "O nome do serviço");
        if (!nome || !Number.isInteger(item?.quantidade) || item.quantidade < 1 || item.quantidade > 999) {
          throw new Error(`Serviço ou quantidade inválida na obra ${indice + 1}.`);
        }
        return { nome, quantidade: item.quantidade };
      });
      if (new Set(servicos.map((item) => item.nome)).size !== servicos.length) {
        throw new Error(`Há serviços repetidos na obra ${indice + 1}.`);
      }
    }
    const resumo = servicos?.map((item) => `${item.quantidade} ${item.nome}`).join(", ");
    const servico = textoOpcional(resumo && resumo.length <= 150 ? resumo : servicos ? "SERVIÇOS MÚLTIPLOS" : obra.servico, 150, "O serviço");
    const contratante = textoOpcional(obra.contratante, 200, "O cliente");
    if (!servico || !contratante) {
      throw new Error(`Informe serviço e cliente da obra ${indice + 1}.`);
    }
    const localizacaoNome = textoOpcional(obra.localizacaoNome, 200, "O nome da localização");
    const localizacaoUrl = textoOpcional(obra.localizacaoUrl, 1000, "O link da localização", false);
    const observacoes = textoOpcional(obra.observacoes, 2000, "As observações da obra");
    validarLocalizacaoUrl(localizacaoUrl);
    const materialEntregue = obra.materialEntregue === undefined ? undefined : textoOpcional(obra.materialEntregue, 2000, "O material entregue");
    const equipeExtra = obra.equipeExtra ?? (obra.id ? Boolean(database.prepare('SELECT equipe_extra FROM obras_formacao WHERE id=?').get(obra.id)?.equipe_extra) : false);
    if (typeof equipeExtra !== 'boolean' || equipeExtra && (!obraPlanejadaId || obra.reescalaObraId != null)) {
      throw new Error('Equipe extra exige obra planejada e não pode ser uma reescalação.');
    }
    return { id: obra.id, equipeExtra, materialEntregue, reescalaObraId: obra.reescalaObraId, nome, obraPlanejadaId, obraPlanejadaVersao, servico, servicos, contratante, localizacaoNome, localizacaoUrl, observacoes,
      dataInicio: obra.dataInicio, dataFimPrevista: obra.dataFimPrevista };
  });
  const planejadasIds = resultado.flatMap((obra) => obra.obraPlanejadaId == null ? [] : [obra.obraPlanejadaId]);
  if (new Set(planejadasIds).size !== planejadasIds.length) {
    throw new Error("A mesma obra planejada não pode ser vinculada duas vezes à mesma escalação.");
  }
  return resultado;
}

function salvarObrasFormacao(formacaoId: number, obras: NovaObraFormacao[], reavaliarRascunho = false): void {
  const etapa = database.prepare("SELECT tipo_execucao AS tipo, status_aprovacao AS status FROM formacoes_equipe WHERE id=?").get(formacaoId) as { tipo: TipoExecucao; status: string };
  const anteriores = database.prepare("SELECT id, concluida, resultado_etapa AS resultadoEtapa, obra_planejada_id AS planejamentoId, reescala_obra_id AS reescalaObraId FROM obras_formacao WHERE formacao_id = ?")
    .all(formacaoId) as unknown as { id: number; concluida: number; resultadoEtapa: ResultadoEtapa | null; planejamentoId: number | null; reescalaObraId: number | null }[];
  const ids = obras.flatMap((obra) => obra.id === undefined ? [] : [obra.id]);
  if (new Set(ids).size !== ids.length || ids.some((id) => !anteriores.some((obra) => obra.id === id))) {
    throw new Error("Há identificadores repetidos ou obras que não pertencem a esta escalação. Recarregue e tente novamente.");
  }
  if (anteriores.some((obra) => obra.concluida && !ids.includes(obra.id))) {
    throw new Error("Uma obra concluída não pode ser removida. Recarregue a escalação para preservar os checks.");
  }
  if (anteriores.some(obra => obra.resultadoEtapa && !ids.includes(obra.id))) throw new Error("Uma obra com resultado registrado não pode ser removida pelo formulário. Use a exclusão com prévia.");
  anteriores.filter((obra) => !ids.includes(obra.id)).forEach((obra) => {
    database.prepare("DELETE FROM obras_formacao WHERE id = ? AND formacao_id = ?").run(obra.id, formacaoId);
  });
  // Libera as posições antes de reordenar, preservando os IDs e os checks existentes.
  database.prepare("UPDATE obras_formacao SET ordem = -id, obra_planejada_id = NULL WHERE formacao_id = ?").run(formacaoId);
  const inserir = database.prepare(`
    INSERT INTO obras_formacao (
      formacao_id, ordem, servico, contratante, localizacao_nome,
      localizacao_url, observacoes, data_inicio, data_fim_prevista, servicos_json, nome, obra_planejada_id, obra_planejada_versao
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const atualizar = database.prepare(`UPDATE obras_formacao SET ordem = ?, servico = ?, contratante = ?,
    localizacao_nome = ?, localizacao_url = ?, observacoes = ?, data_inicio = ?, data_fim_prevista = ?, servicos_json = ?,
    nome = ?, obra_planejada_id = ?, obra_planejada_versao = ?
    WHERE id = ? AND formacao_id = ?`);
  const origensUsadas = new Set<number>();
  obras.forEach((obra, indice) => {
    const anterior = anteriores.find((item) => item.id === obra.id);
    const mesmoVinculo = anterior && anterior.planejamentoId === (obra.obraPlanejadaId ?? null);
    const fluxo = etapa.status === "RASCUNHO" ? null : mesmoVinculo && !reavaliarRascunho
      ? (obra.obraPlanejadaId ? fluxoDaObra(obra.obraPlanejadaId, formacaoId) : null)
      : validarVinculoEtapa(obra.obraPlanejadaId ?? null, etapa.tipo, formacaoId, obra.equipeExtra);
    let reescalaObraId = obra.reescalaObraId === undefined
      ? (mesmoVinculo ? anterior.reescalaObraId : null) : obra.reescalaObraId;
    if (obra.equipeExtra) reescalaObraId = null;
    if (!obra.equipeExtra && obra.obraPlanejadaId && reescalaObraId == null && (!mesmoVinculo || reavaliarRascunho)) {
      reescalaObraId = buscarObraPlanejada(obra.obraPlanejadaId)!.pendenciasReescalacao[0]?.obraId ?? null;
    }
    if ((anterior?.concluida || anterior?.resultadoEtapa) && reescalaObraId !== anterior.reescalaObraId) {
      throw new Error("Desmarque a conclusão antes de trocar a origem da reescalação.");
    }
    if (reescalaObraId != null) {
      validarId(reescalaObraId, "A origem da reescalação");
      validarPendenciaReescala(reescalaObraId, formacaoId, obra.obraPlanejadaId ?? null);
      const origem = database.prepare("SELECT f.tipo_execucao AS tipo FROM obras_formacao o JOIN formacoes_equipe f ON f.id=o.formacao_id WHERE o.id=?").get(reescalaObraId) as { tipo: string };
      if (origem.tipo !== etapa.tipo) throw new Error("A reescalação precisa preservar a etapa de entrega ou montagem da origem.");
      const raiz = raizReescala(reescalaObraId);
      if (origensUsadas.has(raiz)) {
        throw new Error("A mesma pendência não pode ser reescalada duas vezes na escalação.");
      }
      origensUsadas.add(raiz);
    }
    const valores = [indice + 1, obra.servico, obra.contratante, obra.localizacaoNome ?? null,
      obra.localizacaoUrl ?? null, obra.observacoes ?? null, obra.dataInicio, obra.dataFimPrevista,
      obra.servicos ? JSON.stringify(obra.servicos) : null, obra.nome ?? null, obra.obraPlanejadaId ?? null, obra.obraPlanejadaVersao ?? null];
    const obraId = obra.id === undefined ? Number(inserir.run(formacaoId, ...valores).lastInsertRowid) : obra.id;
    if (obra.id !== undefined) atualizar.run(...valores, obra.id, formacaoId);
    database.prepare('UPDATE obras_formacao SET equipe_extra=? WHERE id=?').run(Number(obra.equipeExtra === true), obraId);
    database.prepare("UPDATE obras_formacao SET reescala_obra_id = ? WHERE id = ?").run(reescalaObraId, obraId);
    if (obra.materialEntregue !== undefined) database.prepare("UPDATE obras_formacao SET material_entregue=? WHERE id=?").run(obra.materialEntregue, obraId);
    if (fluxo && etapa.tipo === "MONTAGEM_INSTALACAO") database.prepare("UPDATE obras_formacao SET entrega_origem_obra_id=? WHERE id=?").run(fluxo.entregaOrigemObraId, obraId);
  });
}

export function alterarConclusaoObra(
  formacaoId: number, obraId: number, concluida: boolean,
  usuarioId?: number | null, usuarioNome?: string | null
): FormacaoEquipe {
  validarId(formacaoId, "A escalação");
  validarId(obraId, "A obra");
  if (typeof concluida !== "boolean") throw new Error("Informe se a obra foi concluída.");
  const atual = buscarFormacaoPorId(formacaoId);
  if (!atual) throw new Error("Escalação não encontrada.");
  if (atual.tipoExecucao === "ENTREGA") throw new Error("Registre o resultado real da entrega: não realizada, parcial ou completa.");
  if (["CONCLUIDA", "CANCELADA"].includes(atual.situacaoExecucao)) {
    throw new Error("Uma escalação concluída ou cancelada não pode alterar os checks das obras.");
  }
  if (!["LIBERADA", "APROVADA"].includes(atual.statusAprovacao)) {
    throw new Error("Salve a escalação antes de registrar a conclusão das obras.");
  }
  const obra = atual.obras.find((item) => item.id === obraId);
  if (!obra) throw new Error("A obra não pertence a esta escalação. Recarregue e tente novamente.");
  if (obra.concluida === concluida) return atual;
  database.exec("BEGIN");
  try {
    database.prepare("UPDATE obras_formacao SET concluida = ? WHERE id = ? AND formacao_id = ?")
      .run(concluida ? 1 : 0, obraId, formacaoId);
    if (obra.obraPlanejadaId && buscarObraPlanejada(obra.obraPlanejadaId)?.fluxoGerenciado) {
      database.prepare("UPDATE obras_formacao SET resultado_etapa=? WHERE id=?").run(concluida ? "COMPLETA" : "NAO_REALIZADA", obraId);
    }
    database.prepare("UPDATE formacoes_equipe SET atualizado_em = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE id = ?").run(formacaoId);
    registrarHistorico(formacaoId, "CONCLUSAO_OBRA", `Obra ${obra.ordem} ${concluida ? "concluída" : "marcada como não concluída"}.`,
      { obraId, concluida: obra.concluida }, { obraId, concluida }, usuarioId, usuarioNome);
    database.exec("COMMIT");
    return buscarFormacaoPorId(formacaoId)!;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

function periodoDasObras(obras: NovaObraFormacao[]) {
  return {
    dataInicio: obras.reduce((menor, obra) => obra.dataInicio < menor ? obra.dataInicio : menor, obras[0].dataInicio),
    dataFimPrevista: obras.reduce((maior, obra) => obra.dataFimPrevista > maior ? obra.dataFimPrevista : maior, obras[0].dataFimPrevista),
  };
}

export function registrarResultadosEtapas(id: number, dados: { revisaoObras: unknown; obras: Array<{
  obraId: number; resultado: ResultadoEtapa; materialEntregue?: string | null; observacao?: string | null; confirmarEntregaParcial?: boolean; confirmarOutrasEntregas?: boolean;
}> }, retificacao = false): FormacaoEquipe {
  validarId(id, "A escalação");
  if (!Array.isArray(dados.obras) || !dados.obras.length || dados.obras.some(o => !o || typeof o !== "object") || new Set(dados.obras.map(o => o.obraId)).size !== dados.obras.length) throw new Error("Informe resultados únicos por obra.");
  database.exec("SAVEPOINT resultados");
  try {
    const atual = buscarFormacaoPorId(id);
    if (!atual || (retificacao ? atual.situacaoExecucao !== "CONCLUIDA" : ["CONCLUIDA","CANCELADA"].includes(atual.situacaoExecucao)) || !["LIBERADA","APROVADA"].includes(atual.statusAprovacao)) throw new Error("Selecione uma escalação salva no estado correto.");
    if (dados.revisaoObras !== atual.revisaoObras) throw new PendenciasEncerramentoError("CONFIRMACAO_OBRAS_DESATUALIZADA", atual);
    for (const item of dados.obras) {
      const obra = atual.obras.find(o => o.id === item.obraId);
      if (!obra || !["NAO_REALIZADA","PARCIAL","COMPLETA"].includes(item.resultado)) throw new Error("Obra ou resultado da etapa inválido.");
      const fluxo = retificacao ? (obra.obraPlanejadaId ? fluxoDaObra(obra.obraPlanejadaId, id) : null) : validarEtapaExistente(obra.obraPlanejadaId ?? null, atual.tipoExecucao, id);
      if (!obra.equipeExtra && atual.tipoExecucao === "ENTREGA" && item.resultado === "PARCIAL" && fluxo?.modalidadeEntregas === "UNICA") {
        if (item.confirmarEntregaParcial !== true) throw new Error("Confirme a alteração de entrega única para parcial.");
        database.prepare("UPDATE obras_planejadas SET modalidade_entregas='PARCIAL',versao=versao+1,atualizado_em=CURRENT_TIMESTAMP WHERE id=?").run(obra.obraPlanejadaId!);
        database.prepare(`INSERT INTO historico_obras_planejadas (obra_planejada_id,tipo,descricao,dados_anteriores_json,dados_novos_json)
          VALUES (?,'ENTREGA_PARCIAL','Entrega única passou a parcial por confirmação explícita.',?,?)`)
          .run(obra.obraPlanejadaId!, JSON.stringify({ modalidadeEntregas: "UNICA" }), JSON.stringify({ modalidadeEntregas: "PARCIAL", formacaoId: id }));
      }
      if (!obra.equipeExtra && atual.tipoExecucao === "ENTREGA" && item.resultado === "COMPLETA" && fluxo?.entregasAbertas.length && item.confirmarOutrasEntregas !== true) throw new Error(`Há outras viagens abertas: #${fluxo.entregasAbertas.join(', #')}. Confirme que continuarão abertas e impedirão liberar a montagem até seu encerramento.`);
      const material = textoOpcional(item.materialEntregue === undefined ? obra.materialEntregue : item.materialEntregue, 2000, "O material entregue");
      const observacao = textoOpcional(item.observacao, 2000, "A observação do resultado");
      database.prepare("UPDATE obras_formacao SET resultado_etapa=?,concluida=?,material_entregue=?,observacao_etapa=? WHERE id=?")
        .run(item.resultado, item.resultado === "COMPLETA" ? 1 : 0, material, observacao, obra.id);
    }
    const novo = buscarFormacaoPorId(id)!;
    registrarHistorico(id, "RESULTADO_ETAPA", `${atual.tipoExecucao}: resultados individuais registrados; avanço somente no encerramento.`, atual.obras, novo.obras, null, "Operação local");
    database.prepare("UPDATE formacoes_equipe SET atualizado_em=strftime('%Y-%m-%d %H:%M:%f','now') WHERE id=?").run(id);
    database.exec("RELEASE resultados");
    return buscarFormacaoPorId(id)!;
  } catch (error) { database.exec("ROLLBACK TO resultados; RELEASE resultados"); throw error; }
}


/** Resultados, histórico e encerramento compartilham a mesma transação. */
export function concluirOuRetificarFormacao(id: number, dados: Parameters<typeof registrarResultadosEtapas>[1] & {
  confirmar?: unknown; dataFim?: string; justificativa?: unknown;
}, retificacao = false): FormacaoEquipe {
  if (dados.confirmar !== true) throw new Error("Confirme explicitamente o resumo dos resultados.");
  database.exec("BEGIN IMMEDIATE");
  try {
    const antes = buscarFormacaoPorId(id);
    if (!antes) throw new Error("Escalação não encontrada.");
    if (antes.revisaoObras !== dados.revisaoObras) throw new PendenciasEncerramentoError("CONFIRMACAO_OBRAS_DESATUALIZADA", antes);
    if (!Array.isArray(dados.obras) || dados.obras.length !== antes.obras.length || antes.obras.some(o => !dados.obras.some(i => i && i.obraId === o.id))) throw new Error("Informe um resultado explícito para cada obra.");
    const justificativa = retificacao ? textoOpcional(dados.justificativa as string, 2000, "A justificativa") : null;
    if (retificacao) {
      if (antes.situacaoExecucao !== "CONCLUIDA") throw new Error("Retificação disponível apenas para escalações concluídas.");
      if (!justificativa || justificativa.length < 10) throw new Error("Informe justificativa complementar com pelo menos 10 caracteres.");
      for (const obra of antes.obras) {
        const item = dados.obras.find(i => i.obraId === obra.id)!;
        if (item.resultado === obra.resultadoEtapa) continue;
        const dependencia = database.prepare(`SELECT 1 FROM obras_formacao o JOIN formacoes_equipe f ON f.id=o.formacao_id
          WHERE f.id<>? AND f.situacao_execucao<>'CANCELADA' AND
          (o.reescala_obra_id=? OR o.entrega_origem_obra_id=? OR (? IS NOT NULL AND o.obra_planejada_id=? AND f.id>?)) LIMIT 1`)
          .get(id, obra.id, obra.id, obra.obraPlanejadaId ?? null, obra.obraPlanejadaId ?? null, id);
        if (dependencia) throw new Error("Há etapas ou reescalações dependentes. Cancele as tentativas abertas e revise o histórico antes de retificar.");
      }
    } else if (["CONCLUIDA", "CANCELADA"].includes(antes.situacaoExecucao)) throw new Error("Selecione uma escalação aberta.");
    const registrada = registrarResultadosEtapas(id, dados, retificacao);
    if (!retificacao) encerrarFormacao(id, dados.dataFim ?? "", undefined, undefined, { confirmarPendencias: true, revisaoObras: registrada.revisaoObras });
    else {
      registrarHistorico(id, "RETIFICACAO_RESULTADO", justificativa!, antes.obras, registrada.obras, null, "Operação local");
      for (const planejamentoId of new Set(antes.obras.flatMap(o => o.obraPlanejadaId ? [o.obraPlanejadaId] : []))) {
        database.prepare(`INSERT INTO historico_obras_planejadas(obra_planejada_id,tipo,descricao,dados_anteriores_json,dados_novos_json)
          VALUES (?,'RETIFICACAO_RESULTADO',?,?,?)`).run(planejamentoId, justificativa!, JSON.stringify({formacaoId:id,obras:antes.obras}), JSON.stringify({formacaoId:id,obras:registrada.obras}));
      }
    }
    listarObrasNaoConcluidas();
    database.exec("COMMIT");
    return buscarFormacaoPorId(id)!;
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}
