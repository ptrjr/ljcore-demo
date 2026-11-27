import { database } from "../database/database.js";

import {
  gerarRelatorioMensal,
} from "./relatorio-mensal.service.js";

interface FuncionarioBancoHoras {
  id: number;
  numeroFolha: string;
  nome: string;
  funcao: string | null;
  departamento: string | null;
  ativo: number;
}

interface SaldoFechamentos {
  funcionarioId: number;
  quantidadeFechamentos: number;
  saldoOficialMinutos: number;
  ultimaCompetenciaAno: number | null;
  ultimaCompetenciaMes: number | null;
}

function formatarMinutos(
  totalMinutos: number
): string {
  const sinal =
    totalMinutos < 0
      ? "-"
      : "";

  const absoluto =
    Math.abs(
      totalMinutos
    );

  const horas =
    Math.floor(
      absoluto / 60
    );

  const minutos =
    absoluto % 60;

  return (
    `${sinal}` +
    `${String(horas).padStart(2, "0")}:` +
    `${String(minutos).padStart(2, "0")}`
  );
}

export function gerarBancoHorasConsolidado(
  ano: number,
  mes: number
) {
  if (
    !Number.isInteger(ano) ||
    ano < 2000 ||
    ano > 2100
  ) {
    throw new Error(
      "Ano inválido."
    );
  }

  if (
    !Number.isInteger(mes) ||
    mes < 1 ||
    mes > 12
  ) {
    throw new Error(
      "Mês inválido."
    );
  }

  const funcionarios =
    database
      .prepare(`
        SELECT
          funcionario.id,

          funcionario.numero_folha
            AS numeroFolha,

          funcionario.nome,
          funcionario.funcao,
          funcionario.departamento,
          funcionario.ativo

        FROM funcionarios funcionario

        WHERE funcionario.ativo = 1

        OR EXISTS (
          SELECT 1
          FROM fechamentos_mensais fechamento
          WHERE fechamento.funcionario_id =
            funcionario.id
        )

        ORDER BY
          funcionario.ativo DESC,
          funcionario.nome
      `)
      .all() as unknown as
        FuncionarioBancoHoras[];

  const saldosFechados =
    database
      .prepare(`
        SELECT
          fechamento.funcionario_id
            AS funcionarioId,

          COUNT(fechamento.id)
            AS quantidadeFechamentos,

          COALESCE(
            SUM(
              fechamento.saldo_mensal_minutos
            ),
            0
          ) AS saldoOficialMinutos,

          MAX(fechamento.ano)
            AS ultimaCompetenciaAno,

          MAX(
            CASE
              WHEN fechamento.ano = (
                SELECT MAX(f2.ano)
                FROM fechamentos_mensais f2
                WHERE f2.funcionario_id =
                  fechamento.funcionario_id
              )
              THEN fechamento.mes
              ELSE NULL
            END
          ) AS ultimaCompetenciaMes

        FROM fechamentos_mensais fechamento

        GROUP BY
          fechamento.funcionario_id
      `)
      .all() as unknown as
        SaldoFechamentos[];

  const saldosPorFuncionario =
    new Map(
      saldosFechados.map(
        (saldo) => [
          saldo.funcionarioId,
          saldo,
        ]
      )
    );

  /*
   * A competência atual usa a mesma regra
   * D-1 do relatório mensal.
   */
  const relatorioAtual =
    gerarRelatorioMensal(
      ano,
      mes
    );

  const competenciaPorFuncionario =
    new Map(
      relatorioAtual.itens.map(
        (item) => [
          item.funcionarioId,
          item,
        ]
      )
    );

  const itens =
    funcionarios.map(
      (funcionario) => {
        const saldoFechado =
          saldosPorFuncionario.get(
            funcionario.id
          );

        const competenciaAtual =
          competenciaPorFuncionario.get(
            funcionario.id
          );

        const saldoOficialMinutos =
          saldoFechado
            ?.saldoOficialMinutos ??
          0;

        /*
         * Se a competência consultada já
         * estiver fechada, o saldo dela já
         * está dentro do saldo oficial.
         */
        const competenciaJaFechada =
          competenciaAtual
            ? (
                competenciaAtual.status ===
                  "FECHADA" ||
                competenciaAtual.status ===
                  "FECHADA_COM_PENDENCIA"
              )
            : false;

        const projecaoAtualMinutos =
          competenciaAtual &&
          !competenciaJaFechada
            ? competenciaAtual
                .saldoMensalMinutos
            : 0;

        const saldoProjetadoMinutos =
          saldoOficialMinutos +
          projecaoAtualMinutos;

        return {
          funcionarioId:
            funcionario.id,

          numeroFolha:
            funcionario.numeroFolha,

          nome:
            funcionario.nome,

          funcao:
            funcionario.funcao,

          departamento:
            funcionario.departamento,

          ativo:
            Boolean(
              funcionario.ativo
            ),

          quantidadeFechamentos:
            saldoFechado
              ?.quantidadeFechamentos ??
            0,

          ultimaCompetenciaFechada:
            saldoFechado
              ?.ultimaCompetenciaAno &&
            saldoFechado
              ?.ultimaCompetenciaMes
              ? (
                  `${String(
                    saldoFechado
                      .ultimaCompetenciaMes
                  ).padStart(
                    2,
                    "0"
                  )}/` +
                  `${saldoFechado
                    .ultimaCompetenciaAno}`
                )
              : null,

          saldoOficialMinutos,

          saldoOficialFormatado:
            formatarMinutos(
              saldoOficialMinutos
            ),

          projecaoAtualMinutos,

          projecaoAtualFormatada:
            formatarMinutos(
              projecaoAtualMinutos
            ),

          saldoProjetadoMinutos,

          saldoProjetadoFormatado:
            formatarMinutos(
              saldoProjetadoMinutos
            ),

          statusCompetenciaAtual:
            competenciaAtual
              ?.status ??
            null,

          pendenciasCompetenciaAtual:
            competenciaAtual
              ?.pendencias ??
            [],

          competenciaJaFechada,
        };
      }
    );

  const totalOficialMinutos =
    itens.reduce(
      (
        total,
        item
      ) =>
        total +
        item.saldoOficialMinutos,
      0
    );

  const totalProjecaoMinutos =
    itens.reduce(
      (
        total,
        item
      ) =>
        total +
        item.projecaoAtualMinutos,
      0
    );

  const totalProjetadoMinutos =
    totalOficialMinutos +
    totalProjecaoMinutos;

  return {
    competenciaProjecao: {
      ano,
      mes,

      dataCorte:
        relatorioAtual
          .competencia
          .dataCorte,

      parcial:
        relatorioAtual
          .competencia
          .parcial,
    },

    quantidadeFuncionarios:
      itens.length,

    totais: {
      saldoOficialMinutos:
        totalOficialMinutos,

      saldoOficialFormatado:
        formatarMinutos(
          totalOficialMinutos
        ),

      projecaoAtualMinutos:
        totalProjecaoMinutos,

      projecaoAtualFormatada:
        formatarMinutos(
          totalProjecaoMinutos
        ),

      saldoProjetadoMinutos:
        totalProjetadoMinutos,

      saldoProjetadoFormatado:
        formatarMinutos(
          totalProjetadoMinutos
        ),
    },

    itens,
  };
}