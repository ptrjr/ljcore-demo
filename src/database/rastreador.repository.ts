import { dataCalendarioValida, motivoDataJornada } from "../services/periodo-analise-rastreador.service.js";
import { validarHorariosJornada, CamposJornadaError } from "../services/validacao-jornada.service.js";
import { veiculoTransferidoNaData } from "./troca-escalacao.repository.js";
import { database } from "./database.js";
import { aplicabilidadeRastreamento } from "../services/rastreamento-aplicavel.service.js";

export interface JornadaRastreador {
  id: number;
  formacaoId: number;
  data: string;
  entrada1: string | null;
  saida1: string | null;
  entrada2: string | null;
  saida2: string | null;
  observacao: string | null;
  conferido: number;
  equipeNome: string;
  veiculoPlaca: string;
}

export interface DadosJornadaRastreador {
  formacaoId: number;
  data: string;
  entrada1?: string | null;
  saida1?: string | null;
  entrada2?: string | null;
  saida2?: string | null;
  observacao?: string | null;
  conferido?: boolean;
  excecaoPeriodo?: boolean;
  motivoExcecao?: string|null;
}

export type AcaoSugestaoAutomatica =
  | "CRIADA"
  | "ATUALIZADA"
  | "PRESERVADA_CONFERIDA";

export interface ResultadoSugestaoAutomatica {
  acao: AcaoSugestaoAutomatica;
  jornada: JornadaRastreador;
}

export function validarDataJornadaNaFormacao(formacaoId:number,data:string,excecao?:{excecaoPeriodo?:boolean;motivoExcecao?:string|null}) {
  if(!dataCalendarioValida(data))throw new CamposJornadaError({data:"Informe uma data real no formato AAAA-MM-DD."});
  const formacao=database.prepare(`SELECT data_inicio AS dataInicio,data_fim_prevista AS dataFimPrevista,data_fim AS dataFim,
    veiculo_terceirizado AS veiculoTerceirizado,veiculo_id AS veiculoId,lider_id AS liderId,
    situacao_execucao AS situacaoExecucao,status_aprovacao AS statusAprovacao,
    (SELECT COUNT(*) FROM integrantes_formacao i WHERE i.formacao_id=formacoes_equipe.id) AS integrantes
    FROM formacoes_equipe WHERE id=?`).get(formacaoId) as any;
  if(!formacao)throw new Error("Escalação não encontrada.");
  const aplicabilidade=aplicabilidadeRastreamento({...formacao,integrantes:Array(formacao.integrantes)});
  if(!aplicabilidade.aplicavel)throw new Error(aplicabilidade.motivo);
  if(formacao.situacaoExecucao==='CANCELADA' || !['LIBERADA','APROVADA'].includes(formacao.statusAprovacao))throw new Error('Selecione uma escalação salva e não cancelada.');
  if(data<formacao.dataInicio || formacao.dataFim && data>formacao.dataFim)throw new Error('A jornada está fora do período de execução da escalação e não pode ser salva, conferida ou ajustada.');
  if(veiculoTransferidoNaData(formacaoId,data))throw new Error('O veículo foi transferido nesta data. Registre a jornada na nova escalação.');
  formacao.obras=database.prepare('SELECT data_inicio AS dataInicio,data_fim_prevista AS dataFimPrevista FROM obras_formacao WHERE formacao_id=?').all(formacaoId);
  const anterior=database.prepare('SELECT excecao_periodo AS excecaoPeriodo,motivo_excecao AS motivoExcecao FROM jornadas_rastreador WHERE formacao_id=? AND data=?').get(formacaoId,data) as any;
  const opcoes=excecao ?? anterior ?? {};
  const motivo=motivoDataJornada(formacao,data);
  if(motivo && !(opcoes.excecaoPeriodo && typeof opcoes.motivoExcecao==='string' && opcoes.motivoExcecao.trim().length>=5 && opcoes.motivoExcecao.length<=2000))throw new Error(motivo+' Para trabalho excepcional, confirme a exceção e informe o motivo (5 a 2000 caracteres).');
  return {excecaoPeriodo:Boolean(opcoes.excecaoPeriodo),motivoExcecao:opcoes.motivoExcecao?.trim()||null};
}

function validarDadosJornada(dados:DadosJornadaRastreador) {
  if(!Number.isSafeInteger(dados.formacaoId)||dados.formacaoId<=0)throw new Error('A formação é obrigatória.');
  const excecao=validarDataJornadaNaFormacao(dados.formacaoId,dados.data,dados);
  validarHorariosJornada(dados,dados.conferido===true);
  return excecao;
}

export function salvarJornadaRastreador(
  dados: DadosJornadaRastreador
): JornadaRastreador {
  return gravarJornadaRastreador(dados, "MANUAL");
}

function gravarJornadaRastreador(
  dados: DadosJornadaRastreador,
  origem: "MANUAL" | "KHRONOS"
): JornadaRastreador {
  const excecao=validarDadosJornada(dados);

  database
    .prepare(`
      INSERT INTO jornadas_rastreador (
        formacao_id,
        data,
        entrada_1,
        saida_1,
        entrada_2,
        saida_2,
        observacao,
        conferido,
        origem, excecao_periodo, motivo_excecao
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)

      ON CONFLICT(formacao_id, data)
      DO UPDATE SET
        entrada_1 =
          excluded.entrada_1,

        saida_1 =
          excluded.saida_1,

        entrada_2 =
          excluded.entrada_2,

        saida_2 =
          excluded.saida_2,

        observacao =
          excluded.observacao,

        conferido =
          excluded.conferido,

        origem = excluded.origem,
        excecao_periodo=excluded.excecao_periodo,motivo_excecao=excluded.motivo_excecao,

        atualizado_em =
          CURRENT_TIMESTAMP
    `)
    .run(
      dados.formacaoId,
      dados.data,
      dados.entrada1 || null,
      dados.saida1 || null,
      dados.entrada2 || null,
      dados.saida2 || null,
      dados.observacao?.trim() || null,
      dados.conferido ? 1 : 0,
      origem, excecao.excecaoPeriodo?1:0, excecao.motivoExcecao
    );

  return buscarJornadaRastreador(
    dados.formacaoId,
    dados.data
  )!;
}

/*
 * Salva uma sugestão produzida pela análise
 * automática do Khronos.
 *
 * Uma jornada conferida manualmente nunca é
 * alterada por esta função.
 */
export function salvarSugestaoAutomaticaJornada(
  dados: DadosJornadaRastreador
): ResultadoSugestaoAutomatica {
  validarDadosJornada(dados);

  const jornadaExistente =
    buscarJornadaRastreador(
      dados.formacaoId,
      dados.data
    );

  if (
    jornadaExistente &&
    jornadaExistente.conferido === 1
  ) {
    return {
      acao:
        "PRESERVADA_CONFERIDA",

      jornada:
        jornadaExistente,
    };
  }

  const acao:
    AcaoSugestaoAutomatica =
      jornadaExistente
        ? "ATUALIZADA"
        : "CRIADA";

  const jornada =
    gravarJornadaRastreador({
      ...dados,

      /*
       * Uma sugestão automática sempre fica
       * aguardando conferência humana.
       */
      conferido: false,
    }, "KHRONOS");

  return {
    acao,
    jornada,
  };
}

export function buscarJornadaRastreador(
  formacaoId: number,
  data: string
): JornadaRastreador | undefined {
  return database
    .prepare(`
      SELECT
        jornada.id,

        jornada.formacao_id
          AS formacaoId,

        jornada.data,

        jornada.entrada_1
          AS entrada1,

        jornada.saida_1
          AS saida1,

        jornada.entrada_2
          AS entrada2,

        jornada.saida_2
          AS saida2,

        jornada.observacao,
        jornada.conferido, jornada.excecao_periodo AS excecaoPeriodo, jornada.motivo_excecao AS motivoExcecao,

        COALESCE(
  NULLIF(
    TRIM(formacao.servico),
    ''
  ),
  equipe.nome
) AS equipeNome,

        veiculo.placa
          AS veiculoPlaca

      FROM jornadas_rastreador jornada

      INNER JOIN formacoes_equipe formacao
        ON formacao.id =
          jornada.formacao_id

      INNER JOIN equipes equipe
        ON equipe.id =
          formacao.equipe_id

      INNER JOIN veiculos veiculo
        ON veiculo.id =
          formacao.veiculo_id

      WHERE jornada.formacao_id = ?
        AND jornada.data = ?
    `)
    .get(
      formacaoId,
      data
    ) as JornadaRastreador | undefined;
}

export function listarJornadasRastreador(
  formacaoId: number
): JornadaRastreador[] {
  return database
    .prepare(`
      SELECT
        jornada.id,

        jornada.formacao_id
          AS formacaoId,

        jornada.data,

        jornada.entrada_1
          AS entrada1,

        jornada.saida_1
          AS saida1,

        jornada.entrada_2
          AS entrada2,

        jornada.saida_2
          AS saida2,

        jornada.observacao,
        jornada.conferido,

        COALESCE(
  NULLIF(
    TRIM(formacao.servico),
    ''
  ),
  equipe.nome
) AS equipeNome,

        veiculo.placa
          AS veiculoPlaca

      FROM jornadas_rastreador jornada

      INNER JOIN formacoes_equipe formacao
        ON formacao.id =
          jornada.formacao_id

      INNER JOIN equipes equipe
        ON equipe.id =
          formacao.equipe_id

      INNER JOIN veiculos veiculo
        ON veiculo.id =
          formacao.veiculo_id

      WHERE jornada.formacao_id = ?

      ORDER BY jornada.data DESC
    `)
    .all(
      formacaoId
    ) as unknown as JornadaRastreador[];
}

export function confirmarJornadaRastreador(
  jornadaId: number
): JornadaRastreador {
  if (
    !Number.isInteger(jornadaId) ||
    jornadaId <= 0
  ) {
    throw new Error(
      "Jornada inválida."
    );
  }

  const referencia = database
    .prepare(`
      SELECT
        formacao_id AS formacaoId,
        data
      FROM jornadas_rastreador
      WHERE id = ?
    `)
    .get(jornadaId) as {
      formacaoId: number;
      data: string;
    } | undefined;

  if (!referencia) {
    throw new Error(
      "Jornada não encontrada."
    );
  }

  validarDataJornadaNaFormacao(referencia.formacaoId, referencia.data);
  validarHorariosJornada(buscarJornadaRastreador(referencia.formacaoId,referencia.data)!,true);

  database
    .prepare(`
      UPDATE jornadas_rastreador
      SET
        conferido = 1,
        atualizado_em =
          CURRENT_TIMESTAMP
      WHERE id = ?
    `)
    .run(jornadaId);

  return buscarJornadaRastreador(
    referencia.formacaoId,
    referencia.data
  )!;
}
