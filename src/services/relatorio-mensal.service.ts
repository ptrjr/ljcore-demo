import { periodoCompetencia } from "./contrato-funcionario.service.js";
import { database } from "../database/database.js";

import {
  calcularCompetenciaMensal,
} from "./competencia.service.js";

type StatusRelatorio =
  | "ABERTA"
  | "PRONTA_PARA_FECHAR"
  | "PENDENTE"
  | "FECHADA"
  | "FECHADA_COM_PENDENCIA"
  | "ERRO";

interface FuncionarioRelatorio {
  id: number;
  numeroFolha: string;
  nome: string;
  funcao: string | null;
  departamento: string | null;
  empresa: string | null;
  usaRastreador: number;
}

interface ResumoAjustesSecullum {
  quantidadeAjustesSecullum: number;
  quantidadeDiasAjustadosSecullum: number;
  quantidadeBatidasAjustadasSecullum: number;
}

interface FechamentoRelatorio {
  id: number;

  status:
    | "FECHADA"
    | "FECHADA_COM_PENDENCIA";

  justificativaPendencia:
    | string
    | null;

  fonteHorasEfetivas:
    | "RASTREADOR"
    | "SECULLUM";

  cargaObrigatoriaMinutos: number;
  horasEfetivasMinutos: number;
  horasSecullumMinutos: number;
  horasRastreadorMinutos: number;
  horasExtrasMinutos: number;
  faltasMinutos: number;
  saldoMensalMinutos: number;
  fechadoEm: string;
}

function validarCompetencia(
  ano: number,
  mes: number
): void {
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
}

function formatarMinutos(
  totalMinutos: number
): string {
  const sinal =
    totalMinutos < 0
      ? "-"
      : "";

  const absoluto =
    Math.abs(totalMinutos);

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

function obterPeriodo(
  ano: number,
  mes: number
): {
  inicio: string;
  fim: string;
} {
  const {periodoInicio:inicio,periodoFim:fim}=periodoCompetencia(ano,mes);
  return {inicio,fim};
}

function obterDataAtualIso(): string {
  const agora =
    new Date();

  const ano =
    agora.getFullYear();

  const mes =
    String(
      agora.getMonth() + 1
    ).padStart(
      2,
      "0"
    );

  const dia =
    String(
      agora.getDate()
    ).padStart(
      2,
      "0"
    );

  return `${ano}-${mes}-${dia}`;
}

function obterDataAnteriorIso(): string {
  const data =
    new Date();

  data.setDate(
    data.getDate() - 1
  );

  const ano =
    data.getFullYear();

  const mes =
    String(
      data.getMonth() + 1
    ).padStart(
      2,
      "0"
    );

  const dia =
    String(
      data.getDate()
    ).padStart(
      2,
      "0"
    );

  return `${ano}-${mes}-${dia}`;
}

export function gerarRelatorioMensal(
  ano: number,
  mes: number
) {
  validarCompetencia(
    ano,
    mes
  );

  const periodo =
    obterPeriodo(
      ano,
      mes
    );

  const competenciaEncerrada =
    periodo.fim <
    obterDataAtualIso();

  /*
   * Competências encerradas consideram
   * o mês inteiro. A competência atual
   * considera somente até ontem.
   */
  const dataCorte =
    competenciaEncerrada
      ? periodo.fim
      : obterDataAnteriorIso();

  /*
   * Inclui quem possuía vínculo em pelo
   * menos um dia da competência.
   */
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
          funcionario.empresa,

          COALESCE(
            configuracao.usa_rastreador,
            0
          ) AS usaRastreador

        FROM funcionarios funcionario

        LEFT JOIN configuracoes_funcionario
          configuracao
          ON configuracao.funcionario_id =
            funcionario.id

        WHERE EXISTS (SELECT 1 FROM contratos_funcionario contrato WHERE contrato.funcionario_id=funcionario.id AND (contrato.admissao IS NULL OR contrato.admissao<=?) AND (contrato.desligamento IS NULL OR contrato.desligamento>=?))

        ORDER BY funcionario.nome
      `)
      .all(
        periodo.fim,
        periodo.inicio
      ) as unknown as
        FuncionarioRelatorio[];

  const consultarFechamento =
    database.prepare(`
      SELECT
        fechamento.id,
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

        fechamento.saldo_mensal_minutos
          AS saldoMensalMinutos,

        fechamento.fechado_em
          AS fechadoEm

      FROM fechamentos_mensais fechamento

      WHERE fechamento.funcionario_id = ?
        AND fechamento.ano = ?
        AND fechamento.mes = ?
    `);

  const consultarResumoAjustesSecullum =
    database.prepare(`
      SELECT
        COUNT(*)
          AS quantidadeAjustesSecullum,

        COUNT(
          DISTINCT data_marcacao
        )
          AS quantidadeDiasAjustadosSecullum,

        COALESCE(
          SUM(
            quantidade_campos_alterados
          ),
          0
        )
          AS quantidadeBatidasAjustadasSecullum

      FROM ajustes_secullum

      WHERE funcionario_id = ?
        AND competencia = ?
    `);

  const competenciaTexto =
    periodo.inicio.slice(
      0,
      7
    );

  const itens: Array<{
    funcionarioId: number;
    numeroFolha: string;
    nome: string;
    funcao: string | null;
    departamento: string | null;
    empresa: string | null;
    quantidadeAjustesSecullum: number;
    quantidadeDiasAjustadosSecullum: number;
    quantidadeBatidasAjustadasSecullum: number;
    usaRastreador: boolean;
    status: StatusRelatorio;

    fonteHorasEfetivas:
      | "RASTREADOR"
      | "SECULLUM"
      | null;

    cargaObrigatoriaMinutos: number;
    cargaObrigatoriaFormatada: string;
    horasEfetivasMinutos: number;
    horasEfetivasFormatadas: string;
    horasSecullumMinutos: number;
    horasSecullumFormatadas: string;
    horasRastreadorMinutos: number;
    horasRastreadorFormatadas: string;
    horasExtrasMinutos: number;
    horasExtrasFormatadas: string;
    faltasMinutos: number;
    faltasFormatadas: string;
    saldoMensalMinutos: number;
    saldoMensalFormatado: string;
    pendencias: string[];
    justificativaPendencia: string | null;
    fechamentoId: number | null;
    fechadoEm: string | null;
    erro: string | null;
  }> = [];

  for (
    const funcionario of
    funcionarios
  ) {
    const resumoAjustesConsultado =
  consultarResumoAjustesSecullum
    .get(
      funcionario.id,
      competenciaTexto
    ) as unknown as
      | ResumoAjustesSecullum
      | undefined;

const resumoAjustesSecullum:
  ResumoAjustesSecullum =
    resumoAjustesConsultado ?? {
      quantidadeAjustesSecullum:
        0,

      quantidadeDiasAjustadosSecullum:
        0,

      quantidadeBatidasAjustadasSecullum:
        0,
    };

    const fechamento =
      consultarFechamento.get(
        funcionario.id,
        ano,
        mes
      ) as
        FechamentoRelatorio |
        undefined;

    if (fechamento) {
      itens.push({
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

        empresa:
          funcionario.empresa,

        ...resumoAjustesSecullum,

        usaRastreador:
          Boolean(
            funcionario.usaRastreador
          ),

        status:
          fechamento.status,

        fonteHorasEfetivas:
          fechamento
            .fonteHorasEfetivas,

        cargaObrigatoriaMinutos:
          fechamento
            .cargaObrigatoriaMinutos,

        cargaObrigatoriaFormatada:
          formatarMinutos(
            fechamento
              .cargaObrigatoriaMinutos
          ),
                  horasEfetivasMinutos:
          fechamento
            .horasEfetivasMinutos,

        horasEfetivasFormatadas:
          formatarMinutos(
            fechamento
              .horasEfetivasMinutos
          ),

        horasSecullumMinutos:
          fechamento
            .horasSecullumMinutos,

        horasSecullumFormatadas:
          formatarMinutos(
            fechamento
              .horasSecullumMinutos
          ),

        horasRastreadorMinutos:
          fechamento
            .horasRastreadorMinutos,

        horasRastreadorFormatadas:
          formatarMinutos(
            fechamento
              .horasRastreadorMinutos
          ),

        horasExtrasMinutos:
          fechamento
            .horasExtrasMinutos,

        horasExtrasFormatadas:
          formatarMinutos(
            fechamento
              .horasExtrasMinutos
          ),

        faltasMinutos:
          fechamento
            .faltasMinutos,

        faltasFormatadas:
          formatarMinutos(
            fechamento
              .faltasMinutos
          ),

        saldoMensalMinutos:
          fechamento
            .saldoMensalMinutos,

        saldoMensalFormatado:
          formatarMinutos(
            fechamento
              .saldoMensalMinutos
          ),

        pendencias:
          fechamento.status ===
          "FECHADA_COM_PENDENCIA"
            ? [
                fechamento
                  .justificativaPendencia ??
                "Fechada com pendência.",
              ]
            : [],

        justificativaPendencia:
          fechamento
            .justificativaPendencia,

        fechamentoId:
          fechamento.id,

        fechadoEm:
          fechamento.fechadoEm,

        erro:
          null,
      });

      continue;
    }

    try {
      const competencia =
        calcularCompetenciaMensal(
          funcionario.id,
          ano,
          mes,
          dataCorte
        );

      const usaRastreador =
        Boolean(
          funcionario.usaRastreador
        );

      const secullumCompleto =
        competencia
          .conferencia
          .completa;

      const rastreadorCompleto =
        competencia
          .conferencia
          .rastreadorCompleto;

      const pendencias:
        string[] = [];

      if (!secullumCompleto) {
        if (
          competencia
            .conferencia
            .diasSemCartao
            .length > 0
        ) {
          pendencias.push(
            `${competencia.conferencia.diasSemCartao.length} dia(s) sem cartão`
          );
        }

        if (
          competencia
            .conferencia
            .diasParaRevisar
            .length > 0
        ) {
          pendencias.push(
            `${competencia.conferencia.diasParaRevisar.length} dia(s) para revisar no Secullum`
          );
        }
      }

      if (
        usaRastreador &&
        !rastreadorCompleto
      ) {
        pendencias.push(
          "Conferência do rastreador pendente"
        );
      }

      const status:
        StatusRelatorio =
          !competenciaEncerrada
            ? "ABERTA"
            : pendencias.length > 0
              ? "PENDENTE"
              : "PRONTA_PARA_FECHAR";

      /*
       * Enquanto a competência estiver
       * aberta, o rastreador somente vira
       * fonte se estiver completo.
       */
      const fonteHorasEfetivas:
        | "RASTREADOR"
        | "SECULLUM" =
          usaRastreador &&
          rastreadorCompleto
            ? "RASTREADOR"
            : "SECULLUM";

      const horasSecullumMinutos =
        competencia
          .resumo
          .horasRegistradasMinutos;

      const horasRastreadorMinutos =
        competencia
          .resumo
          .horasRastreadorMinutos;

      const horasEfetivasMinutos =
        fonteHorasEfetivas ===
        "RASTREADOR"
          ? horasRastreadorMinutos
          : horasSecullumMinutos;

      const cargaObrigatoriaMinutos =
        competencia
          .resumo
          .cargaObrigatoriaMinutos;

      const saldoMensalMinutos =
        horasEfetivasMinutos -
        cargaObrigatoriaMinutos;

      itens.push({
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

        empresa:
          funcionario.empresa,

        ...resumoAjustesSecullum,

        usaRastreador,

        status,

        fonteHorasEfetivas,

        cargaObrigatoriaMinutos,

        cargaObrigatoriaFormatada:
          formatarMinutos(
            cargaObrigatoriaMinutos
          ),

        horasEfetivasMinutos,

        horasEfetivasFormatadas:
          formatarMinutos(
            horasEfetivasMinutos
          ),

        horasSecullumMinutos,

        horasSecullumFormatadas:
          formatarMinutos(
            horasSecullumMinutos
          ),

        horasRastreadorMinutos,

        horasRastreadorFormatadas:
          formatarMinutos(
            horasRastreadorMinutos
          ),

        horasExtrasMinutos:
          competencia
            .resumo
            .horasExtrasMinutos,

        horasExtrasFormatadas:
          competencia
            .resumo
            .horasExtrasFormatadas,

        faltasMinutos:
          competencia
            .resumo
            .faltasMinutos,

        faltasFormatadas:
          competencia
            .resumo
            .faltasFormatadas,

        saldoMensalMinutos,

        saldoMensalFormatado:
          formatarMinutos(
            saldoMensalMinutos
          ),

        pendencias,

        justificativaPendencia:
          null,

        fechamentoId:
          null,

        fechadoEm:
          null,

        erro:
          null,
      });
    } catch (error) {
      const mensagem =
        error instanceof Error
          ? error.message
          : "Erro desconhecido.";

      itens.push({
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

        empresa:
          funcionario.empresa,

        ...resumoAjustesSecullum,

        usaRastreador:
          Boolean(
            funcionario.usaRastreador
          ),

        status:
          "ERRO",

        fonteHorasEfetivas:
          null,

        cargaObrigatoriaMinutos:
          0,

        cargaObrigatoriaFormatada:
          "00:00",

        horasEfetivasMinutos:
          0,

        horasEfetivasFormatadas:
          "00:00",

        horasSecullumMinutos:
          0,

        horasSecullumFormatadas:
          "00:00",

        horasRastreadorMinutos:
          0,

        horasRastreadorFormatadas:
          "00:00",

        horasExtrasMinutos:
          0,

        horasExtrasFormatadas:
          "00:00",

        faltasMinutos:
          0,

        faltasFormatadas:
          "00:00",

        saldoMensalMinutos:
          0,

        saldoMensalFormatado:
          "00:00",

        pendencias: [
          mensagem,
        ],

        justificativaPendencia:
          null,

        fechamentoId:
          null,

        fechadoEm:
          null,

        erro:
          mensagem,
      });
    }
  }

  const somar =
    (
      obterValor:
        (
          item: typeof itens[number]
        ) => number
    ) =>
      itens.reduce(
        (
          total,
          item
        ) =>
          total +
          obterValor(item),
        0
      );

  const totais = {
    cargaObrigatoriaMinutos:
      somar(
        (item) =>
          item
            .cargaObrigatoriaMinutos
      ),

    horasEfetivasMinutos:
      somar(
        (item) =>
          item
            .horasEfetivasMinutos
      ),

    horasSecullumMinutos:
      somar(
        (item) =>
          item
            .horasSecullumMinutos
      ),

    horasRastreadorMinutos:
      somar(
        (item) =>
          item
            .horasRastreadorMinutos
      ),

    horasExtrasMinutos:
      somar(
        (item) =>
          item
            .horasExtrasMinutos
      ),

    faltasMinutos:
      somar(
        (item) =>
          item
            .faltasMinutos
      ),
          saldoMensalMinutos:
      somar(
        (item) =>
          item
            .saldoMensalMinutos
      ),

    quantidadeAjustesSecullum:
      somar(
        (item) =>
          item
            .quantidadeAjustesSecullum
      ),

    quantidadeDiasAjustadosSecullum:
      somar(
        (item) =>
          item
            .quantidadeDiasAjustadosSecullum
      ),

    quantidadeBatidasAjustadasSecullum:
      somar(
        (item) =>
          item
            .quantidadeBatidasAjustadasSecullum
      ),
  };

  return {
    competencia: {
      ano,
      mes,

      inicio:
        periodo.inicio,

      fim:
        periodo.fim,

      dataCorte,

      parcial:
        !competenciaEncerrada,
    },

    quantidadeFuncionarios:
      itens.length,

    resumoStatus: {
      abertas:
        itens.filter(
          (item) =>
            item.status ===
            "ABERTA"
        ).length,

      fechadas:
        itens.filter(
          (item) =>
            item.status ===
              "FECHADA" ||
            item.status ===
              "FECHADA_COM_PENDENCIA"
        ).length,

      prontas:
        itens.filter(
          (item) =>
            item.status ===
            "PRONTA_PARA_FECHAR"
        ).length,

      pendentes:
        itens.filter(
          (item) =>
            item.status ===
            "PENDENTE"
        ).length,

      erros:
        itens.filter(
          (item) =>
            item.status ===
            "ERRO"
        ).length,
    },

    totais: {
      ...totais,

      cargaObrigatoriaFormatada:
        formatarMinutos(
          totais
            .cargaObrigatoriaMinutos
        ),

      horasEfetivasFormatadas:
        formatarMinutos(
          totais
            .horasEfetivasMinutos
        ),

      horasSecullumFormatadas:
        formatarMinutos(
          totais
            .horasSecullumMinutos
        ),

      horasRastreadorFormatadas:
        formatarMinutos(
          totais
            .horasRastreadorMinutos
        ),

      horasExtrasFormatadas:
        formatarMinutos(
          totais
            .horasExtrasMinutos
        ),

      faltasFormatadas:
        formatarMinutos(
          totais
            .faltasMinutos
        ),

      saldoMensalFormatado:
        formatarMinutos(
          totais
            .saldoMensalMinutos
        ),
    },

    itens,
  };
}