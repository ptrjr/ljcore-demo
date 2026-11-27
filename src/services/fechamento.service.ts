import { database } from "../database/database.js";
import { calcularCompetenciaMensal } from "./competencia.service.js";

type StatusFechamento =
  | "FECHADA"
  | "FECHADA_COM_PENDENCIA";

type FonteHorasEfetivas =
  | "RASTREADOR"
  | "SECULLUM";

export interface FechamentoMensal {
  id: number;
  funcionarioId: number;
  funcionarioNome: string;
  ano: number;
  mes: number;
  status: StatusFechamento;
  justificativaPendencia: string | null;
  fonteHorasEfetivas: FonteHorasEfetivas;
  cargaObrigatoriaMinutos: number;
  horasEfetivasMinutos: number;
  horasSecullumMinutos: number;
  horasRastreadorMinutos: number;
  horasExtrasMinutos: number;
  faltasMinutos: number;
  diferencaRastreadorSecullumMinutos: number;
  saldoMensalMinutos: number;
  fechadoEm: string;
}

function formatarMinutos(
  totalMinutos: number
): string {
  const sinal =
    totalMinutos < 0 ? "-" : "";

  const absoluto =
    Math.abs(totalMinutos);

  const horas =
    Math.floor(absoluto / 60);

  const minutos =
    absoluto % 60;

  return `${sinal}${String(horas).padStart(
    2,
    "0"
  )}:${String(minutos).padStart(
    2,
    "0"
  )}`;
}

export function fecharCompetenciaMensal(
  funcionarioId: number,
  ano: number,
  mes: number,
  justificativaPendencia?: string
) {
  if (
    !Number.isInteger(funcionarioId) ||
    funcionarioId <= 0
  ) {
    throw new Error(
      "Funcionário inválido."
    );
  }

  if (
    !Number.isInteger(ano) ||
    ano < 2000 ||
    ano > 2100
  ) {
    throw new Error("Ano inválido.");
  }

  if (
    !Number.isInteger(mes) ||
    mes < 1 ||
    mes > 12
  ) {
    throw new Error("Mês inválido.");
  }

  const fechamentoExistente = database
    .prepare(`
      SELECT id
      FROM fechamentos_mensais
      WHERE funcionario_id = ?
        AND ano = ?
        AND mes = ?
    `)
    .get(
      funcionarioId,
      ano,
      mes
    );

  if (fechamentoExistente) {
    throw new Error(
      "Esta competência já está fechada."
    );
  }

  const competencia =
    calcularCompetenciaMensal(
      funcionarioId,
      ano,
      mes
    );

  /*
   * Pendências do Secullum continuam bloqueando
   * completamente o fechamento.
   */
  if (!competencia.conferencia.completa) {
    throw new Error(
      "Não é possível fechar: existem cartões ausentes ou batidas do Secullum para revisar."
    );
  }

  const usaRastreador =
    competencia.funcionario
      .usaRastreador;

  const rastreadorIncompleto =
    usaRastreador &&
    !competencia.conferencia
      .rastreadorCompleto;

  const justificativa =
    justificativaPendencia?.trim() ?? "";

  /*
   * Rastreador incompleto permite fechamento,
   * mas exige justificativa.
   */
  if (
    rastreadorIncompleto &&
    justificativa.length < 5
  ) {
    throw new Error(
      "Informe uma justificativa para fechar a competência com o rastreador incompleto."
    );
  }

  const status: StatusFechamento =
    rastreadorIncompleto
      ? "FECHADA_COM_PENDENCIA"
      : "FECHADA";

  /*
   * Se o rastreador estiver incompleto, usamos
   * o Secullum para não calcular o mês apenas
   * com uma parte dos dados do rastreador.
   */
  const fonteHorasEfetivas:
    FonteHorasEfetivas =
      usaRastreador &&
      !rastreadorIncompleto
        ? "RASTREADOR"
        : "SECULLUM";

  const horasEfetivasMinutos =
    fonteHorasEfetivas === "RASTREADOR"
      ? competencia.resumo
          .horasRastreadorMinutos
      : competencia.resumo
          .horasRegistradasMinutos;

  const saldoMensalMinutos =
    horasEfetivasMinutos -
    competencia.resumo
      .cargaObrigatoriaMinutos;

  const resultado = database
    .prepare(`
      INSERT INTO fechamentos_mensais (
        funcionario_id,
        ano,
        mes,
        status,
        justificativa_pendencia,
        fonte_horas_efetivas,
        carga_obrigatoria_minutos,
        horas_efetivas_minutos,
        horas_secullum_minutos,
        horas_rastreador_minutos,
        horas_extras_minutos,
        faltas_minutos,
        diferenca_rastreador_secullum_minutos,
        saldo_mensal_minutos,
        dados_json
      )
      VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
    `)
    .run(
      funcionarioId,
      ano,
      mes,
      status,
      rastreadorIncompleto
        ? justificativa
        : null,
      fonteHorasEfetivas,
      competencia.resumo
        .cargaObrigatoriaMinutos,
      horasEfetivasMinutos,
      competencia.resumo
        .horasRegistradasMinutos,
      competencia.resumo
        .horasRastreadorMinutos,
      competencia.resumo
        .horasExtrasMinutos,
      competencia.resumo
        .faltasMinutos,
      competencia.resumo
        .diferencaRastreadorSecullumMinutos,
      saldoMensalMinutos,
      JSON.stringify(competencia)
    );

  return {
    id: Number(
      resultado.lastInsertRowid
    ),

    funcionarioId,
    funcionarioNome:
      competencia.funcionario.nome,

    ano,
    mes,
    status,

    justificativaPendencia:
      rastreadorIncompleto
        ? justificativa
        : null,

    fonteHorasEfetivas,

    cargaObrigatoriaMinutos:
      competencia.resumo
        .cargaObrigatoriaMinutos,

    cargaObrigatoriaFormatada:
      competencia.resumo
        .cargaObrigatoriaFormatada,

    horasEfetivasMinutos,

    horasEfetivasFormatadas:
      formatarMinutos(
        horasEfetivasMinutos
      ),

    saldoMensalMinutos,

    saldoMensalFormatado:
      formatarMinutos(
        saldoMensalMinutos
      ),
  };
}

export function listarFechamentosFuncionario(
  funcionarioId: number
) {
  const fechamentos = database
    .prepare(`
      SELECT
        fechamento.id,

        fechamento.funcionario_id
          AS funcionarioId,

        funcionario.nome
          AS funcionarioNome,

        fechamento.ano,
        fechamento.mes,
        fechamento.status,

        fechamento.justificativa_pendencia
          AS justificativaPendencia,

        fechamento.fonte_horas_efetivas
          AS fonteHorasEfetivas,

        fechamento.carga_obrigatoria_minutos
          AS cargaObrigatoriaMinutos,

        fechamento.horas_efetivas_minutos
          AS horasEfetivasMinutos,

        fechamento.horas_secullum_minutos
          AS horasSecullumMinutos,

        fechamento.horas_rastreador_minutos
          AS horasRastreadorMinutos,

        fechamento.horas_extras_minutos
          AS horasExtrasMinutos,

        fechamento.faltas_minutos
          AS faltasMinutos,

        fechamento.diferenca_rastreador_secullum_minutos
          AS diferencaRastreadorSecullumMinutos,

        fechamento.saldo_mensal_minutos
          AS saldoMensalMinutos,

        fechamento.fechado_em
          AS fechadoEm

      FROM fechamentos_mensais fechamento

      INNER JOIN funcionarios funcionario
        ON funcionario.id =
          fechamento.funcionario_id

      WHERE fechamento.funcionario_id = ?

      ORDER BY
        fechamento.ano,
        fechamento.mes
    `)
    .all(
      funcionarioId
    ) as unknown as FechamentoMensal[];

  let saldoAcumuladoMinutos = 0;

  return fechamentos.map(
    (fechamento) => {
      saldoAcumuladoMinutos +=
        fechamento.saldoMensalMinutos;

      return {
        ...fechamento,

        cargaObrigatoriaFormatada:
          formatarMinutos(
            fechamento
              .cargaObrigatoriaMinutos
          ),

        horasEfetivasFormatadas:
          formatarMinutos(
            fechamento
              .horasEfetivasMinutos
          ),

        saldoMensalFormatado:
          formatarMinutos(
            fechamento
              .saldoMensalMinutos
          ),

        saldoAcumuladoMinutos,

        saldoAcumuladoFormatado:
          formatarMinutos(
            saldoAcumuladoMinutos
          ),
      };
    }
  );
}

export function obterDadosFechamento(
  fechamentoId: number
) {
  const fechamento = database
    .prepare(`
      SELECT
        dados_json AS dadosJson
      FROM fechamentos_mensais
      WHERE id = ?
    `)
    .get(fechamentoId) as {
      dadosJson: string;
    } | undefined;

  if (!fechamento) {
    throw new Error(
      "Fechamento não encontrado."
    );
  }

  return JSON.parse(
    fechamento.dadosJson
  );
}