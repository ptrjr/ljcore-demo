import { periodoCompetencia } from "./periodo-competencia.service.js";
import { database } from "../database/database.js";
import {
  calcularCompetenciaMensal,
} from "./competencia.service.js";

export type PeriodoFalta =
  | "INTEGRAL"
  | "MATUTINO"
  | "VESPERTINO"
  | "A_CONFERIR";

interface FuncionarioRelatorioFalta {
  id: number;
  numeroFolha: string;
  nome: string;
  empresa: string | null;
}

export interface FaltaRelatorio {
  funcionarioId: number;
  numeroFolha: string;
  funcionarioNome: string;
  empresa: string;
  data: string;
  periodo: PeriodoFalta;
  faltasMinutos: number;
  faltasFormatadas: string;
  horariosEncontrados: string[];
  motivoClassificacao: string;
}

export interface GrupoFaltasEmpresa {
  empresa: string;
  quantidadeFuncionarios: number;
  quantidadeFaltas: number;
  faltas: FaltaRelatorio[];
  mensagem: string;
}

export interface RelatorioFaltasMensal {
  competencia: {
    ano: number;
    mes: number;
    inicio: string;
    fim: string;
    dataLimite: string;
    parcial: boolean;
  };

  quantidadeFuncionariosAnalisados: number;
  quantidadeFuncionariosComFalta: number;
  quantidadeFaltasConfirmadas: number;
  quantidadeParaConferir: number;

  grupos: GrupoFaltasEmpresa[];
  faltas: FaltaRelatorio[];
  mensagemCompleta: string;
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
      "O ano informado é inválido."
    );
  }

  if (
    !Number.isInteger(mes) ||
    mes < 1 ||
    mes > 12
  ) {
    throw new Error(
      "O mês informado é inválido."
    );
  }
}

function formatarNumero(
  valor: number
): string {
  return String(valor).padStart(
    2,
    "0"
  );
}

function obterHojeBrasil(): string {
  const partes =
    new Intl.DateTimeFormat(
      "en-CA",
      {
        timeZone:
          "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }
    ).formatToParts(
      new Date()
    );

  const obterParte = (
    tipo: Intl.DateTimeFormatPartTypes
  ): string =>
    partes.find(
      (parte) =>
        parte.type === tipo
    )?.value ?? "";

  return (
    `${obterParte("year")}-` +
    `${obterParte("month")}-` +
    `${obterParte("day")}`
  );
}

function subtrairUmDia(
  dataIso: string
): string {
  const [
    ano,
    mes,
    dia,
  ] = dataIso
    .split("-")
    .map(Number);

  return new Date(
    Date.UTC(
      ano,
      mes - 1,
      dia - 1
    )
  )
    .toISOString()
    .slice(0, 10);
}

function formatarDataIso(
  data: Date
): string {
  return data
    .toISOString()
    .slice(0, 10);
}

function obterPeriodoCorte(
  ano: number,
  mes: number
): {
  inicio: string;
  fim: string;
  anoAnterior: number;
  mesAnterior: number;
} {
  const {periodoInicio:inicio,periodoFim:fim}=periodoCompetencia(ano,mes);
  const dataInicio=new Date(inicio+'T12:00:00Z');
  return {inicio,fim,anoAnterior:dataInicio.getUTCFullYear(),mesAnterior:dataInicio.getUTCMonth()+1};
}

function formatarDataBrasileira(
  dataIso: string
): string {
  return dataIso
    .split("-")
    .reverse()
    .join("/");
}

function formatarMinutos(
  totalMinutos: number
): string {
  const horas =
    Math.floor(
      totalMinutos / 60
    );

  const minutos =
    totalMinutos % 60;

  return (
    `${formatarNumero(horas)}:` +
    `${formatarNumero(minutos)}`
  );
}

function horarioParaMinutos(
  horario: string
): number | null {
  const [
    horas,
    minutos,
  ] = horario
    .split(":")
    .map(Number);

  if (
    !Number.isInteger(horas) ||
    !Number.isInteger(minutos)
  ) {
    return null;
  }

  return (
    horas * 60 +
    minutos
  );
}

/*
 * O relatório de faltas não pode confundir
 * batidas incompletas com falta. Só entra
 * aqui o dia que o próprio Secullum marcou
 * explicitamente como "Falta".
 */
function textoIndicaFalta(
  valor: string | null | undefined
): boolean {
  return Boolean(
    valor
      ?.normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .includes("FALTA")
  );
}

function possuiFaltaExplicita(
  statusSecullum: string | null,
  horarios: Array<string | null>
): boolean {
  return (
    textoIndicaFalta(statusSecullum) ||
    horarios.some(textoIndicaFalta)
  );
}

function formatarPeriodo(
  periodo: PeriodoFalta
): string {
  const descricoes:
    Record<
      PeriodoFalta,
      string
    > = {
      INTEGRAL:
        "integral",

      MATUTINO:
        "matutino",

      VESPERTINO:
        "vespertino",

      A_CONFERIR:
        "a conferir",
    };

  return descricoes[periodo];
}

function classificarFalta(
  cargaObrigatoriaMinutos: number,
  faltasMinutos: number,
  horariosEncontrados: string[]
): {
  periodo: PeriodoFalta | null;
  motivo: string;
} {
  const quantidadeBatidas =
    horariosEncontrados.length;

  /*
   * Sem nenhuma batida e com falta
   * equivalente a pelo menos 80% da
   * jornada: falta integral.
   */
  if (
    quantidadeBatidas === 0 &&
    faltasMinutos >=
      cargaObrigatoriaMinutos * 0.8
  ) {
    return {
      periodo:
        "INTEGRAL",

      motivo:
        "Nenhuma batida encontrada e falta equivalente à jornada diária.",
    };
  }

  /*
   * Uma ou três batidas indicam ponto
   * incompleto. Esses casos já pertencem
   * ao controle de pendências de ponto e
   * não devem virar falta automaticamente.
   */
  if (
    quantidadeBatidas === 1 ||
    quantidadeBatidas === 3 ||
    quantidadeBatidas === 5
  ) {
    return {
      periodo:
        null,

      motivo:
        "Quantidade ímpar de batidas; provável pendência de ponto.",
    };
  }

  /*
   * Quatro ou seis batidas representam
   * uma jornada completa. Diferenças
   * pequenas são atraso, intervalo maior
   * ou saída antecipada, não meia falta.
   */
  if (
    quantidadeBatidas === 4 ||
    quantidadeBatidas === 6
  ) {
    return {
      periodo:
        null,

      motivo:
        "Jornada com pares completos de batidas.",
    };
  }

  if (quantidadeBatidas !== 2) {
    return {
      periodo:
        null,

      motivo:
        "Não foi possível classificar a jornada.",
    };
  }

  /*
   * Para considerar meio período,
   * exigimos pelo menos três horas de
   * falta. Isso evita transformar atraso
   * comum em ausência de período.
   */
  if (faltasMinutos < 180) {
    return {
      periodo:
        null,

      motivo:
        "Falta inferior a três horas.",
    };
  }

  const minutos =
    horariosEncontrados
      .map(horarioParaMinutos)
      .filter(
        (
          valor
        ): valor is number =>
          valor !== null
      )
      .sort(
        (a, b) =>
          a - b
      );

  if (minutos.length !== 2) {
    return {
      periodo:
        "A_CONFERIR",

      motivo:
        "Os horários encontrados são inválidos.",
    };
  }

  const primeiraBatida =
    minutos[0];

  const ultimaBatida =
    minutos[1];

  /*
   * Trabalhou pela manhã e encerrou
   * próximo do intervalo: provável
   * ausência no período vespertino.
   */
  if (
    primeiraBatida <=
      9 * 60 &&
    ultimaBatida <=
      14 * 60
  ) {
    return {
      periodo:
        "VESPERTINO",

      motivo:
        "Foram encontradas somente batidas compatíveis com trabalho pela manhã.",
    };
  }

  /*
   * Começou próximo/depois do almoço e
   * permaneceu até o final da tarde:
   * provável ausência no período matutino.
   */
  if (
    primeiraBatida >=
      10 * 60 + 30 &&
    ultimaBatida >=
      16 * 60 + 30
  ) {
    return {
      periodo:
        "MATUTINO",

      motivo:
        "Foram encontradas somente batidas compatíveis com trabalho à tarde.",
    };
  }

  return {
    periodo:
      "A_CONFERIR",

    motivo:
      "As duas batidas não permitem determinar o período com segurança.",
  };
}

function montarMensagemEmpresa(
  empresa: string,
  faltas: FaltaRelatorio[],
  ano: number,
  mes: number,
  inicio: string,
  dataLimite: string
): string {
  const faltasConfirmadas =
    faltas.filter(
      (falta) =>
        falta.periodo !==
        "A_CONFERIR"
    );

  const faltasParaConferir =
    faltas.filter(
      (falta) =>
        falta.periodo ===
        "A_CONFERIR"
    );

  const porFuncionario =
    new Map<
      string,
      FaltaRelatorio[]
    >();

  for (
    const falta of
    faltasConfirmadas
  ) {
    const lista =
      porFuncionario.get(
        falta.funcionarioNome
      ) ?? [];

    lista.push(
      falta
    );

    porFuncionario.set(
      falta.funcionarioNome,
      lista
    );
  }

  const linhas: string[] = [
    `RELATÓRIO DE FALTAS — ${formatarNumero(
      mes
    )}/${ano}`,
    `Empresa: ${empresa}`,
    `Período: ${formatarDataBrasileira(
      inicio
    )} a ${formatarDataBrasileira(
      dataLimite
    )}.`,
    "",
  ];

  if (
    porFuncionario.size === 0
  ) {
    linhas.push(
      "Nenhuma falta confirmada no período."
    );
  } else {
    const funcionarios =
      Array.from(
        porFuncionario.entries()
      ).sort(
        (a, b) =>
          a[0].localeCompare(
            b[0],
            "pt-BR"
          )
      );

    for (
      const [
        nome,
        faltasFuncionario,
      ] of funcionarios
    ) {
      linhas.push(
        nome
      );

      for (
        const falta of
        faltasFuncionario
      ) {
        linhas.push(
          `- ${formatarDataBrasileira(
            falta.data
          )} — ${formatarPeriodo(
            falta.periodo
          )}`
        );
      }

      linhas.push("");
    }
  }

  if (
    faltasParaConferir.length >
    0
  ) {
    linhas.push(
      "CASOS PARA CONFERÊNCIA MANUAL"
    );

    for (
      const falta of
      faltasParaConferir
    ) {
      linhas.push(
        `- ${falta.funcionarioNome}: ` +
        `${formatarDataBrasileira(
          falta.data
        )} — ` +
        `${falta.faltasFormatadas} de falta; ` +
        `batidas: ${
          falta
            .horariosEncontrados
            .join(" / ") ||
          "nenhuma"
        }.`
      );
    }

    linhas.push("");
  }

  return linhas
    .join("\n")
    .trim();
}

export function gerarRelatorioFaltasMensal(
  ano: number,
  mes: number
): RelatorioFaltasMensal {
  validarCompetencia(
    ano,
    mes
  );

  const periodo =
    obterPeriodoCorte(
      ano,
      mes
    );

  const {
    inicio,
    fim,
    anoAnterior,
    mesAnterior,
  } = periodo;

  const hoje =
    obterHojeBrasil();

  if (inicio > hoje) {
    throw new Error(
      "Não é possível gerar relatório de faltas para uma competência futura."
    );
  }

  const ontem =
    subtrairUmDia(
      hoje
    );

  const dataLimite =
    fim < ontem
      ? fim
      : ontem;

  const funcionarios =
    database
      .prepare(`
        SELECT
          id,
          numero_folha
            AS numeroFolha,
          nome,
          empresa

        FROM funcionarios

        WHERE EXISTS (SELECT 1 FROM contratos_funcionario contrato WHERE contrato.funcionario_id=funcionarios.id AND (contrato.admissao IS NULL OR contrato.admissao<=?) AND (contrato.desligamento IS NULL OR contrato.desligamento>=?))

        ORDER BY
          empresa,
          nome
      `)
      .all(
        dataLimite,
        inicio
      ) as unknown as
        FuncionarioRelatorioFalta[];

  const faltas:
    FaltaRelatorio[] = [];

  for (
    const funcionario of
    funcionarios
  ) {
    const competencias = [calcularCompetenciaMensal(funcionario.id,ano,mes,dataLimite)];

    const diasPeriodo =
      competencias.flatMap(
        (competencia) =>
          competencia.dias
      ).filter(
        (dia) =>
          dia.data >= inicio &&
          dia.data <= dataLimite
      );

    for (
      const dia of
      diasPeriodo
    ) {
      const faltaExplicita =
        possuiFaltaExplicita(
          dia.statusSecullum,
          [
            dia.entrada1,
            dia.saida1,
            dia.entrada2,
            dia.saida2,
            dia.entrada3,
            dia.saida3,
          ]
        );

      if (
        !dia.ativoNaData ||
        dia.cargaObrigatoriaMinutos <= 0 ||
        !faltaExplicita
      ) {
        continue;
      }

      const faltasMinutos =
        dia.faltasMinutos > 0
          ? dia.faltasMinutos
          : dia.cargaObrigatoriaMinutos;

      const horariosEncontrados = [
        dia.entrada1,
        dia.saida1,
        dia.entrada2,
        dia.saida2,
        dia.entrada3,
        dia.saida3,
      ].filter(
        (
          horario
        ): horario is string =>
          Boolean(
            horario &&
            horarioParaMinutos(horario) !==
              null
          )
      );

      const classificacao =
        classificarFalta(
          dia.cargaObrigatoriaMinutos,
          faltasMinutos,
          horariosEncontrados
        );

      if (!classificacao.periodo) {
        continue;
      }

      faltas.push({
        funcionarioId:
          funcionario.id,

        numeroFolha:
          funcionario.numeroFolha,

        funcionarioNome:
          funcionario.nome,

        empresa:
          funcionario.empresa ??
          "SEM EMPRESA INFORMADA",

        data:
          dia.data,

        periodo:
          classificacao.periodo,

        faltasMinutos:
          faltasMinutos,

        faltasFormatadas:
          formatarMinutos(
            faltasMinutos
          ),

        horariosEncontrados,

        motivoClassificacao:
          classificacao.motivo,
      });
    }
  }

  faltas.sort(
    (a, b) =>
      a.empresa.localeCompare(
        b.empresa,
        "pt-BR"
      ) ||
      a.funcionarioNome.localeCompare(
        b.funcionarioNome,
        "pt-BR"
      ) ||
      a.data.localeCompare(
        b.data
      )
  );

  const empresas =
    Array.from(
      new Set(
        faltas.map(
          (falta) =>
            falta.empresa
        )
      )
    );

  const grupos:
    GrupoFaltasEmpresa[] =
      empresas.map(
        (empresa) => {
          const faltasEmpresa =
            faltas.filter(
              (falta) =>
                falta.empresa ===
                empresa
            );

          const funcionariosEmpresa =
            new Set(
              faltasEmpresa.map(
                (falta) =>
                  falta.funcionarioId
              )
            );

          return {
            empresa,

            quantidadeFuncionarios:
              funcionariosEmpresa.size,

            quantidadeFaltas:
              faltasEmpresa.filter(
                (falta) =>
                  falta.periodo !==
                  "A_CONFERIR"
              ).length,

            faltas:
              faltasEmpresa,

            mensagem:
              montarMensagemEmpresa(
                empresa,
                faltasEmpresa,
                ano,
                mes,
                inicio,
                dataLimite
              ),
          };
        }
      );

  const funcionariosComFalta =
    new Set(
      faltas
        .filter(
          (falta) =>
            falta.periodo !==
            "A_CONFERIR"
        )
        .map(
          (falta) =>
            falta.funcionarioId
        )
    );

  const quantidadeFaltasConfirmadas =
    faltas.filter(
      (falta) =>
        falta.periodo !==
        "A_CONFERIR"
    ).length;

  const quantidadeParaConferir =
    faltas.filter(
      (falta) =>
        falta.periodo ===
        "A_CONFERIR"
    ).length;

  const mensagemCompleta =
    grupos.length > 0
      ? grupos
          .map(
            (grupo) =>
              grupo.mensagem
          )
          .join(
            "\n\n" +
            "--------------------------------\n\n"
          )
      : (
          `RELATÓRIO DE FALTAS — ` +
          `${formatarNumero(
            mes
          )}/${ano}\n` +
          `Período: ${formatarDataBrasileira(
            inicio
          )} a ${formatarDataBrasileira(
            dataLimite
          )}.\n` +
          "Nenhuma falta confirmada no período."
        );

  return {
    competencia: {
      ano,
      mes,
      inicio,
      fim,
      dataLimite,
      parcial:
        dataLimite < fim,
    },

    quantidadeFuncionariosAnalisados:
      funcionarios.length,

    quantidadeFuncionariosComFalta:
      funcionariosComFalta.size,

    quantidadeFaltasConfirmadas,

    quantidadeParaConferir,

    grupos,
    faltas,
    mensagemCompleta,
  };
}
