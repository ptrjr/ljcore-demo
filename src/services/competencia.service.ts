import { dataCalendarioValida } from "./periodo-analise-rastreador.service.js";
import { validarHorariosJornada } from "./validacao-jornada.service.js";
import { contratoValidoNaData, tipoForaContrato } from "./contrato-funcionario.service.js";
import { periodoCompetencia } from "./contrato-funcionario.service.js";
import { estadoEvidenciaContrato } from "./evidencia-contrato.service.js";
import { database } from "../database/database.js";
import { calcularCalendarioMensal } from "./calendario.service.js";
import { obterUsoRastreador } from "../database/funcionario.repository.js";
import { sqlSucessoraNaTroca } from "../database/troca-escalacao.repository.js";

interface Funcionario {
  id: number;
  nome: string;
  numeroFolha: string;
  admissao: string | null;
  desligamento: string | null;
}

interface MarcacaoBanco {
  data: string;
  statusDia: string | null;
  entrada1: string | null;
  saida1: string | null;
  entrada2: string | null;
  saida2: string | null;
  entrada3: string | null;
  saida3: string | null;
  entrada1Original: string | null;
  saida1Original: string | null;
  entrada2Original: string | null;
  saida2Original: string | null;
  entrada3Original: string | null;
  saida3Original: string | null;
  horasNormaisMinutos: number | null;
  horasExtrasMinutos: number | null;
  faltasMinutos: number | null;
}

interface RastreadorBanco {
  id: number;
  formacaoId: number;
  ajusteId: number | null;
  possuiAjuste: number;
  data: string;
  entrada1: string | null;
  saida1: string | null;
  entrada2: string | null;
  saida2: string | null;
  observacao: string | null;
  conferido: number;
  equipeNome: string;
  veiculoPlaca: string;
  liderNome: string;
}

type BatidaProvavelAusente =
  | "ENTRADA_1"
  | "SAIDA_1"
  | "ENTRADA_2"
  | "SAIDA_2"
  | "INDETERMINADA";

interface PendenciaPonto {
  data: string;
  tipo:
    | "SEM_CARTAO"
    | "BATIDAS_INCOMPLETAS";
  batidaProvavelAusente:
    | BatidaProvavelAusente
    | null;
  horariosEncontrados: string[];
  sugestaoRastreador: {
    entrada1: string | null;
    saida1: string | null;
    entrada2: string | null;
    saida2: string | null;
  } | null;
  mensagem: string;
}

function formatarMinutos(
  totalMinutos: number
): string {
  const sinal =
    totalMinutos < 0 ? "-" : "";

  const valorAbsoluto =
    Math.abs(totalMinutos);

  const horas =
    Math.floor(valorAbsoluto / 60);

  const minutos =
    valorAbsoluto % 60;

  return (
    `${sinal}` +
    `${String(horas).padStart(2, "0")}:` +
    `${String(minutos).padStart(2, "0")}`
  );
}

function horarioParaMinutos(
  horario: string | null | undefined
): number | null {
  if (!horario) {
    return null;
  }

  const [horas, minutos] =
    horario.split(":").map(Number);

  if (
    !Number.isInteger(horas) ||
    !Number.isInteger(minutos)
  ) {
    return null;
  }

  return horas * 60 + minutos;
}

function calcularPeriodo(
  entrada: string | null | undefined,
  saida: string | null | undefined
): number {
  const entradaMinutos =
    horarioParaMinutos(entrada);

  const saidaMinutos =
    horarioParaMinutos(saida);

  if (
    entradaMinutos === null ||
    saidaMinutos === null
  ) {
    return 0;
  }

  if(saidaMinutos<=entradaMinutos)throw new Error("Horários invertidos exigem revisão.");
  return saidaMinutos-entradaMinutos;
}

function calcularTotalJornada(
  entrada1: string | null | undefined,
  saida1: string | null | undefined,
  entrada2: string | null | undefined,
  saida2: string | null | undefined
): number {
  return (
    calcularPeriodo(entrada1, saida1) +
    calcularPeriodo(entrada2, saida2)
  );
}

function calcularDiferencaBatida(
  horarioRastreador:
    | string
    | null
    | undefined,
  horarioSecullum:
    | string
    | null
    | undefined
): number | null {
  const rastreadorMinutos =
    horarioParaMinutos(
      horarioRastreador
    );

  const secullumMinutos =
    horarioParaMinutos(
      horarioSecullum
    );

  if (
    rastreadorMinutos === null ||
    secullumMinutos === null
  ) {
    return null;
  }

  return (
    rastreadorMinutos -
    secullumMinutos
  );
}

function formatarDataBrasileira(
  data: string
): string {
  return data
    .split("-")
    .reverse()
    .join("/");
}

function nomeBatida(
  batida: BatidaProvavelAusente
): string {
  const nomes: Record<
    BatidaProvavelAusente,
    string
  > = {
    ENTRADA_1: "entrada inicial",
    SAIDA_1: "saída para o intervalo",
    ENTRADA_2: "retorno do intervalo",
    SAIDA_2: "saída final",
    INDETERMINADA: "uma das batidas",
  };

  return nomes[batida];
}

function descricaoAusenciaBatida(
  batida: BatidaProvavelAusente
): string {
  if (batida === "INDETERMINADA") {
    return "de uma das batidas";
  }

  return `da ${nomeBatida(batida)}`;
}

function inferirBatidaAusente(
  horariosSecullum: string[],
  rastreador: RastreadorBanco | null
): BatidaProvavelAusente {
  if (
    horariosSecullum.length !== 3 ||
    !rastreador
  ) {
    return "INDETERMINADA";
  }

  const horariosRastreador = [
    rastreador.entrada1,
    rastreador.saida1,
    rastreador.entrada2,
    rastreador.saida2,
  ];

  if (
    horariosRastreador.some(
      (horario) => !horario
    )
  ) {
    return "INDETERMINADA";
  }

  const minutosSecullum =
    horariosSecullum.map(
      (horario) =>
        horarioParaMinutos(horario)!
    );

  const minutosRastreador =
    horariosRastreador.map(
      (horario) =>
        horarioParaMinutos(horario)!
    );

  const candidatos:
    BatidaProvavelAusente[] = [
      "ENTRADA_1",
      "SAIDA_1",
      "ENTRADA_2",
      "SAIDA_2",
    ];

  const resultados =
    candidatos.map(
      (
        batida,
        indiceIgnorado
      ) => {
        const referencia =
          minutosRastreador.filter(
            (_valor, indice) =>
              indice !== indiceIgnorado
          );

        const custo =
          minutosSecullum.reduce(
            (
              total,
              horario,
              indice
            ) =>
              total +
              Math.abs(
                horario -
                  referencia[indice]
              ),
            0
          );

        return {
          batida,
          custo,
        };
      }
    );

  resultados.sort(
    (a, b) =>
      a.custo - b.custo
  );

  /*
   * Evita afirmar qual batida faltou
   * quando duas possibilidades ficaram
   * praticamente empatadas.
   */
  if (
    resultados.length < 2 ||
    resultados[1].custo -
      resultados[0].custo <
      30
  ) {
    return "INDETERMINADA";
  }

  return resultados[0].batida;
}

function funcionarioAtivoNaData(
  funcionario: Funcionario,
  data: string
): boolean {
  return contratoValidoNaData(funcionario.id, data);
}

export function calcularCompetenciaMensal(
  funcionarioId: number,
  ano: number,
  mes: number,
  dataLimite?: string
) {
  const funcionario = database
    .prepare(`
      SELECT
        id,
        nome,
        numero_folha AS numeroFolha,
        admissao,
        desligamento
      FROM funcionarios
      WHERE id = ?
    `)
    .get(
      funcionarioId
    ) as Funcionario | undefined;

  if (!funcionario) {
    throw new Error(
      "Funcionário não encontrado."
    );
  }

  const usaRastreador =
    obterUsoRastreador(
      funcionarioId
    );

  const {periodoInicio:inicio,periodoFim:fim}=periodoCompetencia(ano,mes);
  const anterior=new Date(Date.UTC(ano,mes-2,1));
  const diasCalendario=[...calcularCalendarioMensal(anterior.getUTCFullYear(),anterior.getUTCMonth()+1).dias,
    ...calcularCalendarioMensal(ano,mes).dias];
  const diasDoPeriodo=diasCalendario.filter(dia=>dia.data>=inicio&&dia.data<=fim&&(!dataLimite||dia.data<=dataLimite));

  const marcacoes = database
    .prepare(`
      SELECT
        data,
        status_dia AS statusDia,
        entrada_1 AS entrada1,
        saida_1 AS saida1,
        entrada_2 AS entrada2,
        saida_2 AS saida2,
        entrada_3 AS entrada3,
        saida_3 AS saida3,

        entrada_1_original
          AS entrada1Original,

        saida_1_original
          AS saida1Original,

        entrada_2_original
          AS entrada2Original,

        saida_2_original
          AS saida2Original,

        entrada_3_original
          AS entrada3Original,

        saida_3_original
          AS saida3Original,

        horas_normais_minutos
          AS horasNormaisMinutos,

        horas_extras_minutos
          AS horasExtrasMinutos,

        faltas_minutos
          AS faltasMinutos

      FROM marcacoes_secullum

      WHERE funcionario_id = ?
        AND data BETWEEN ? AND ?

      ORDER BY data
    `)
    .all(
      funcionarioId,
      inicio,
      fim
    ) as unknown as MarcacaoBanco[];

    const cartaoImportadoNoPeriodo =
    database
      .prepare(`
        SELECT id
        FROM cartoes_importados

        WHERE funcionario_id = ?
          AND periodo_inicio <= ?
          AND periodo_fim >= ?

        LIMIT 1
      `)
      .get(
        funcionarioId,
        fim,
        inicio
      );

  const possuiCartaoImportadoNoPeriodo =
    Boolean(
      cartaoImportadoNoPeriodo
    );

  const registrosRastreador =
    database
      .prepare(`
        SELECT
          jornada.id,

          jornada.formacao_id
            AS formacaoId,

          ajuste.id AS ajusteId,

          CASE
            WHEN ajuste.id IS NOT NULL
              THEN 1
            ELSE 0
          END AS possuiAjuste,

          jornada.data,

          COALESCE(
            ajuste.entrada_1,
            jornada.entrada_1
          ) AS entrada1,

          COALESCE(
            ajuste.saida_1,
            jornada.saida_1
          ) AS saida1,

          COALESCE(
            ajuste.entrada_2,
            jornada.entrada_2
          ) AS entrada2,

          COALESCE(
            ajuste.saida_2,
            jornada.saida_2
          ) AS saida2,

          COALESCE(
            ajuste.observacao,
            jornada.observacao
          ) AS observacao,

          COALESCE(
            ajuste.conferido,
            jornada.conferido
          ) AS conferido,

          equipe.nome
            AS equipeNome,

          veiculo.placa
            AS veiculoPlaca,

          lider.nome
            AS liderNome

        FROM jornadas_rastreador jornada

        INNER JOIN formacoes_equipe formacao
          ON formacao.id =
            jornada.formacao_id

        INNER JOIN equipes equipe
          ON equipe.id =
            formacao.equipe_id

        LEFT JOIN veiculos veiculo
          ON veiculo.id =
            formacao.veiculo_id

        LEFT JOIN funcionarios lider
          ON lider.id =
            formacao.lider_id

        LEFT JOIN ajustes_rastreador_funcionario ajuste
          ON ajuste.jornada_rastreador_id =
            jornada.id
          AND ajuste.funcionario_id = ?

        WHERE (
          formacao.lider_id = ?

          OR EXISTS (
            SELECT 1
            FROM integrantes_formacao integrante

            WHERE integrante.formacao_id =
              formacao.id

              AND integrante.funcionario_id = ?
          )
        )

          AND jornada.data
            BETWEEN ? AND ?

          AND jornada.data >=
            formacao.data_inicio
          AND formacao.situacao_execucao <> 'CANCELADA'

          AND (
            formacao.data_fim IS NULL
            OR jornada.data <=
              formacao.data_fim
          )

          AND NOT (${sqlSucessoraNaTroca("formacao", "jornada.data", `sucessora.lider_id = ? OR EXISTS (
            SELECT 1 FROM integrantes_formacao novo_integrante
            WHERE novo_integrante.formacao_id = sucessora.id AND novo_integrante.funcionario_id = ?
          )`)})

        ORDER BY
          jornada.data,
          jornada.id DESC
      `)
      .all(
        funcionarioId,
        funcionarioId,
        funcionarioId,
        inicio,
        fim,
        funcionarioId,
        funcionarioId
      ) as unknown as RastreadorBanco[];

  const marcacoesPorData =
    new Map(
      marcacoes.map(
        (marcacao) => [
          marcacao.data,
          marcacao,
        ]
      )
    );

  const rastreadorPorData =
    new Map<
      string,
      RastreadorBanco
    >();

  for (
    const registro
    of registrosRastreador
  ) {
    if (
      !rastreadorPorData.has(
        registro.data
      )
    ) {
      rastreadorPorData.set(
        registro.data,
        registro
      );
    }
  }

  const diasSemCartao:
    string[] = [];

  const diasParaRevisar:
    string[] = [];

  const diasSemRastreador:
    string[] = [];

  const diasRastreadorPendente:
    string[] = [];

  const pendenciasPonto:
    PendenciaPonto[] = [];
  if(usaRastreador)for(const registro of registrosRastreador){if(!dataCalendarioValida(registro.data))diasRastreadorPendente.push(registro.data);}

  const dias =
    diasDoPeriodo.map(
      (dia) => {
        const marcacao =
          marcacoesPorData.get(
            dia.data
          );

        const rastreador =
          rastreadorPorData.get(
            dia.data
          );

        const ativoNaData =
          funcionarioAtivoNaData(
            funcionario,
            dia.data
          );

        if (
          possuiCartaoImportadoNoPeriodo &&
          ativoNaData &&
          dia.cargaObrigatoriaMinutos >
            0 &&
          !marcacao
        ) {
          diasSemCartao.push(
            dia.data
          );
        }

        const valoresSecullum = [
          marcacao?.entrada1Original ??
            marcacao?.entrada1,

          marcacao?.saida1Original ??
            marcacao?.saida1,

          marcacao?.entrada2Original ??
            marcacao?.entrada2,

          marcacao?.saida2Original ??
            marcacao?.saida2,

          marcacao?.entrada3Original ??
            marcacao?.entrada3,

          marcacao?.saida3Original ??
            marcacao?.saida3,
        ].filter(Boolean);

        /*
         * O cartão pode possuir dois
         * períodos, com quatro valores,
         * ou três períodos, com seis.
         */
        const quantidadeValores =
          valoresSecullum.length;

        const semBatidas =
  quantidadeValores === 0;

if (
  possuiCartaoImportadoNoPeriodo &&
  ativoNaData &&
  dia.cargaObrigatoriaMinutos > 0 &&
  semBatidas
) {
  diasSemCartao.push(
    dia.data
  );
}

        const decisaoForaContrato = !ativoNaData ? estadoEvidenciaContrato(funcionarioId, dia.data) : null;
        const evidenciaForaContrato = !ativoNaData && (valoresSecullum.some(valor => /^\d{2}:\d{2}$/.test(String(valor)))
          || (marcacao?.horasNormaisMinutos ?? 0) > 0 || (marcacao?.horasExtrasMinutos ?? 0) > 0
          || Boolean(rastreador && [rastreador.entrada1,rastreador.saida1,rastreador.entrada2,rastreador.saida2].some(Boolean)))
          ? {tipo: tipoForaContrato(funcionarioId, dia.data),
            mensagem:"Marcações fora do contrato: evidências preservadas para conferência do RH; não contabilizadas na folha.",
            conferida: decisaoForaContrato!.conferida, revisao: decisaoForaContrato!.revisao,
            historico: decisaoForaContrato!.historico } : null;
        if (evidenciaForaContrato && !evidenciaForaContrato.conferida) diasParaRevisar.push(dia.data);
        let ordemSecullumValida=true;
        if(marcacao && valoresSecullum.some(v=>/^\d{2}:\d{2}$/.test(String(v)))){
          try{validarHorariosJornada(marcacao,true);}catch{ordemSecullumValida=false;}
        }
        const batidasIncompletas = ativoNaData && (!ordemSecullumValida ||
          quantidadeValores > 0 &&
          quantidadeValores !== 4 &&
          quantidadeValores !== 6);

        if (batidasIncompletas) {
          diasParaRevisar.push(
            dia.data
          );
        }

        const horasNormaisMinutos =
          ativoNaData ? marcacao?.horasNormaisMinutos ?? 0 : 0;

        const horasExtrasMinutos =
          ativoNaData ? marcacao?.horasExtrasMinutos ?? 0 : 0;

        const horasRegistradasMinutos =
          horasNormaisMinutos +
          horasExtrasMinutos;

        const possuiTrabalhoRegistrado =
          valoresSecullum.length > 0 ||
          horasRegistradasMinutos > 0;

        if (
          usaRastreador &&
          ativoNaData &&
          (
            dia.cargaObrigatoriaMinutos >
              0 ||
            possuiTrabalhoRegistrado
          ) &&
          !rastreador
        ) {
          diasSemRastreador.push(
            dia.data
          );
        }

        let horariosValidos=true;
        if(rastreador){try{validarHorariosJornada(rastreador,true);}catch{horariosValidos=false;}}
        if (
          usaRastreador &&
          ativoNaData &&
          rastreador &&
          (!Boolean(
            rastreador.conferido
          ) || !horariosValidos)
        ) {
          diasRastreadorPendente.push(
            dia.data
          );
        }

        const cargaObrigatoriaMinutos =
          ativoNaData
            ? dia
                .cargaObrigatoriaMinutos
            : 0;

        /*
         * Jornadas pendentes de conferência
         * são exibidas, mas não entram nos
         * cálculos nem nas sugestões de
         * correção.
         */
        const rastreadorConferido =
          ativoNaData &&
          rastreador &&
          horariosValidos && Boolean(
            rastreador.conferido
          )
            ? rastreador
            : null;

        const horasRastreadorMinutos =
          rastreadorConferido
            ? calcularTotalJornada(
                rastreadorConferido
                  .entrada1,

                rastreadorConferido
                  .saida1,

                rastreadorConferido
                  .entrada2,

                rastreadorConferido
                  .saida2
              )
            : null;

        let pendenciaPonto:
          PendenciaPonto | null =
            null;

        if (
  possuiCartaoImportadoNoPeriodo &&
  ativoNaData &&
  cargaObrigatoriaMinutos >
    0 &&
  semBatidas
) {
          pendenciaPonto = {
            data: dia.data,

            tipo:
              "SEM_CARTAO",

            batidaProvavelAusente:
              null,

            horariosEncontrados:
              [],

            sugestaoRastreador:
              rastreadorConferido
                ? {
                    entrada1:
                      rastreadorConferido
                        .entrada1,

                    saida1:
                      rastreadorConferido
                        .saida1,

                    entrada2:
                      rastreadorConferido
                        .entrada2,

                    saida2:
                      rastreadorConferido
                        .saida2,
                  }
                : null,

            mensagem:
              `${funcionario.nome}: ` +
              "não foram encontradas " +
              "batidas em " +
              `${formatarDataBrasileira(
                dia.data
              )}. ` +
              "Verifique e ajuste o " +
              "registro de ponto.",
          };
        } else if (
          batidasIncompletas
        ) {
          const horariosEncontrados =
            valoresSecullum.map(
              String
            );

          const batidaProvavelAusente =
            inferirBatidaAusente(
              horariosEncontrados,
              rastreadorConferido
            );

          const descricaoAusencia =
            descricaoAusenciaBatida(
              batidaProvavelAusente
            );

          pendenciaPonto = {
            data: dia.data,

            tipo:
              "BATIDAS_INCOMPLETAS",

            batidaProvavelAusente,

            horariosEncontrados,

            sugestaoRastreador:
              rastreadorConferido
                ? {
                    entrada1:
                      rastreadorConferido
                        .entrada1,

                    saida1:
                      rastreadorConferido
                        .saida1,

                    entrada2:
                      rastreadorConferido
                        .entrada2,

                    saida2:
                      rastreadorConferido
                        .saida2,
                  }
                : null,

            mensagem:
              `${funcionario.nome}: ` +
              "ajuste necessário em " +
              `${formatarDataBrasileira(
                dia.data
              )}. ` +
              "Foi identificada possível " +
              `ausência ${descricaoAusencia}. ` +
              "Batidas encontradas: " +
              `${horariosEncontrados.join(
                ", "
              )}.`,
          };
        }

        if (pendenciaPonto) {
          pendenciasPonto.push(
            pendenciaPonto
          );
        }

        const diferencaTotalMinutos =
          horasRastreadorMinutos ===
          null
            ? null
            : horasRastreadorMinutos -
              horasRegistradasMinutos;

        return {
          data: dia.data,

          diaSemana:
            dia.diaSemana,

          ativoNaData,
          evidenciaForaContrato,
          horasInformadasForaContratoMinutos: ativoNaData ? 0 : (marcacao?.horasNormaisMinutos ?? 0) + (marcacao?.horasExtrasMinutos ?? 0),

          tipoCalendario:
            ativoNaData
              ? dia.tipo
              : "FORA_DO_CONTRATO",

          descricaoCalendario:
            dia.descricao,

          cargaObrigatoriaMinutos,

          cargaObrigatoriaFormatada:
            formatarMinutos(
              cargaObrigatoriaMinutos
            ),

          possuiCartaoImportado:
            !semBatidas,

          statusSecullum:
            marcacao
              ?.statusDia ??
            null,

          entrada1:
            marcacao
              ?.entrada1Original ??
            marcacao?.entrada1 ??
            null,

          saida1:
            marcacao
              ?.saida1Original ??
            marcacao?.saida1 ??
            null,

          entrada2:
            marcacao
              ?.entrada2Original ??
            marcacao?.entrada2 ??
            null,

          saida2:
            marcacao
              ?.saida2Original ??
            marcacao?.saida2 ??
            null,

          entrada3:
            marcacao
              ?.entrada3Original ??
            marcacao?.entrada3 ??
            null,

          saida3:
            marcacao
              ?.saida3Original ??
            marcacao?.saida3 ??
            null,

          horasNormaisMinutos,

          horasNormaisFormatadas:
            formatarMinutos(
              horasNormaisMinutos
            ),

          horasExtrasMinutos,

          horasExtrasFormatadas:
            formatarMinutos(
              horasExtrasMinutos
            ),

          faltasMinutos:
            ativoNaData ? marcacao?.faltasMinutos ?? 0 : 0,

          horasRegistradasMinutos,

          horasRegistradasFormatadas:
            formatarMinutos(
              horasRegistradasMinutos
            ),

          precisaRevisao:
            batidasIncompletas || Boolean(evidenciaForaContrato && !evidenciaForaContrato.conferida),

          pendenciaPonto,

          rastreador:
            rastreador
              ? {
                  id:
                    rastreador.id,

                  ajusteId:
                    rastreador
                      .ajusteId,

                  possuiAjuste:
                    Boolean(
                      rastreador
                        .possuiAjuste
                    ),

                  formacaoId:
                    rastreador
                      .formacaoId,

                  equipeNome:
                    rastreador
                      .equipeNome,

                  veiculoPlaca:
                    rastreador
                      .veiculoPlaca,

                  liderNome:
                    rastreador
                      .liderNome,

                  entrada1:
                    rastreador
                      .entrada1,

                  saida1:
                    rastreador
                      .saida1,

                  entrada2:
                    rastreador
                      .entrada2,

                  saida2:
                    rastreador
                      .saida2,

                  observacao:
                    rastreador
                      .observacao,

                  conferido:
                    Boolean(
                      rastreador
                        .conferido
                    ),

                  validoParaCalculo:
                    Boolean(
                      rastreador
                        .conferido
                    ),

                  horasMinutos:
                    horasRastreadorMinutos,

                  horasFormatadas:
                    formatarMinutos(
                      horasRastreadorMinutos ??
                        0
                    ),
                }
              : null,

          diferencasBatidas: {
            entrada1Minutos:
              calcularDiferencaBatida(
                rastreadorConferido
                  ?.entrada1,

                marcacao
                  ?.entrada1Original ??
                  marcacao
                    ?.entrada1
              ),

            saida1Minutos:
              calcularDiferencaBatida(
                rastreadorConferido
                  ?.saida1,

                marcacao
                  ?.saida1Original ??
                  marcacao
                    ?.saida1
              ),

            entrada2Minutos:
              calcularDiferencaBatida(
                rastreadorConferido
                  ?.entrada2,

                marcacao
                  ?.entrada2Original ??
                  marcacao
                    ?.entrada2
              ),

            saida2Minutos:
              calcularDiferencaBatida(
                rastreadorConferido
                  ?.saida2,

                marcacao
                  ?.saida2Original ??
                  marcacao
                    ?.saida2
              ),
          },

          diferencaTotalMinutos,

          diferencaTotalFormatada:
            diferencaTotalMinutos ===
            null
              ? null
              : formatarMinutos(
                  diferencaTotalMinutos
                ),
        };
      }
    );

  const cargaObrigatoriaMinutos =
    dias.reduce(
      (total, dia) =>
        total +
        dia.cargaObrigatoriaMinutos,
      0
    );

  const horasRegistradasMinutos =
    dias.reduce(
      (total, dia) =>
        total +
        dia.horasRegistradasMinutos,
      0
    );

  const horasExtrasMinutos =
    dias.reduce(
      (total, dia) =>
        total +
        dia.horasExtrasMinutos,
      0
    );

  const faltasMinutos =
    dias.reduce(
      (total, dia) =>
        total +
        dia.faltasMinutos,
      0
    );

  /*
   * Somente jornadas conferidas possuem
   * horasMinutos diferentes de null.
   */
  const horasRastreadorMinutos =
    dias.reduce(
      (total, dia) =>
        total +
        (
          dia.rastreador
            ?.horasMinutos ??
          0
        ),
      0
    );

  /*
   * Soma somente as diferenças dos dias
   * que possuem uma jornada conferida.
   */
  const diferencaRastreadorSecullumMinutos =
    dias.reduce(
      (total, dia) =>
        total +
        (
          dia.diferencaTotalMinutos ??
          0
        ),
      0
    );

  const quantidadeDiasComRastreador =
    dias.filter(
      (dia) =>
        dia.rastreador
          ?.validoParaCalculo ===
        true
    ).length;

  const saldoCargaEfetivaMinutos =
    horasRegistradasMinutos -
    cargaObrigatoriaMinutos;

  /*
   * Este saldo ainda será parcial enquanto
   * nem todos os dias do rastreador
   * estiverem preenchidos e conferidos.
   */
  const saldoRastreadorCargaMinutos =
    horasRastreadorMinutos -
    cargaObrigatoriaMinutos;

  const projecao220Minutos =
    220 * 60;

  const saldoProjetado220Minutos =
    horasRegistradasMinutos -
    projecao220Minutos;

  return {
    funcionario: {
      ...funcionario,
      usaRastreador,
    },

    competencia: {
      ano,
      mes,
      inicio,
      fim,
    },

    resumo: {
      cargaObrigatoriaMinutos,

      cargaObrigatoriaFormatada:
        formatarMinutos(
          cargaObrigatoriaMinutos
        ),

      horasRegistradasMinutos,

      horasRegistradasFormatadas:
        formatarMinutos(
          horasRegistradasMinutos
        ),

      horasExtrasMinutos,

      horasExtrasFormatadas:
        formatarMinutos(
          horasExtrasMinutos
        ),

      faltasMinutos,

      faltasFormatadas:
        formatarMinutos(
          faltasMinutos
        ),

      saldoCargaEfetivaMinutos,

      saldoCargaEfetivaFormatado:
        formatarMinutos(
          saldoCargaEfetivaMinutos
        ),

      quantidadeDiasComRastreador,

      horasRastreadorMinutos,

      horasRastreadorFormatadas:
        formatarMinutos(
          horasRastreadorMinutos
        ),

      diferencaRastreadorSecullumMinutos,

      diferencaRastreadorSecullumFormatada:
        formatarMinutos(
          diferencaRastreadorSecullumMinutos
        ),

      saldoRastreadorCargaMinutos,

      saldoRastreadorCargaFormatado:
        formatarMinutos(
          saldoRastreadorCargaMinutos
        ),

      projecao220Minutos,

      projecao220Formatada:
        "220:00",

      saldoProjetado220Minutos,

      saldoProjetado220Formatado:
        formatarMinutos(
          saldoProjetado220Minutos
        ),
    },

    conferencia: {
      completa:
        diasSemCartao.length ===
          0 &&
        diasParaRevisar.length ===
          0,

      rastreadorCompleto:
        !usaRastreador ||
        (
          diasSemRastreador.length ===
            0 &&
          diasRastreadorPendente
            .length === 0
        ),

      diasSemCartao,
      diasParaRevisar,
      diasSemRastreador,
      diasRastreadorPendente,
      pendenciasPonto,
    },

    dias,
  };
}
