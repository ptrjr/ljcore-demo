import ExcelJS from "exceljs";
import { database } from "../database/database.js";
import { buscarFormacaoPorId } from "../database/formacao.repository.js";

export function criarPlanilhaEscalacoes(workbook: ExcelJS.Workbook, ano: number, mes: number): void {
  const inicio = `${ano}-${String(mes).padStart(2, '0')}-01`;
  const fim = `${ano}-${String(mes).padStart(2, '0')}-${new Date(Date.UTC(ano, mes, 0)).getUTCDate()}`;
  const aba = workbook.addWorksheet('ESCALAÇÕES');
  aba.columns = [
    ['Escalação', 12], ['Tipo', 20], ['Obra vinculada (ID)', 20], ['Obra', 30], ['Cliente', 30],
    ['Início', 14], ['Término previsto', 18], ['Encerramento', 18], ['Situação', 20],
    ['Veículo', 30], ['Líder', 30], ['Integrantes próprios', 50], ['Terceirizados / diaristas', 40],
    ['Rastreamento', 70],
  ].map(([header, width]) => ({ header: String(header), width: Number(width) }));
  // Seleciona por escalação, sem agrupar pela obra ou depender de cartão Secullum.
  const ids = database.prepare(`SELECT id FROM formacoes_equipe WHERE data_inicio <= ?
    AND COALESCE(data_fim, data_fim_prevista, '9999-12-31') >= ? ORDER BY id`).all(fim, inicio);
  for (const registro of ids) {
    const f = buscarFormacaoPorId(Number(registro.id))!;
    for (const obra of f.obras) {
      if (obra.dataInicio > fim || obra.dataFimPrevista < inicio || f.dataFim && f.dataFim < inicio) continue;
      aba.addRow([f.id, obra.equipeExtra ? 'EQUIPE EXTRA' : 'ORIGINAL', obra.obraPlanejadaId ?? null,
        obra.nome || obra.servico, obra.contratante, obra.dataInicio, obra.dataFimPrevista, f.dataFim,
        f.situacaoExecucao, f.veiculoTerceirizado ? 'TERCEIRIZADO' : f.veiculos.map(v => v.placa).join(', '),
        f.liderNome || '', [...new Set([f.liderNome, ...f.integrantes.map(i => i.nome)].filter(Boolean))].join(', '),
        f.terceirizados.map(i => i.nome).join(', '), f.rastreamento.motivo]);
    }
  }
  aba.getRow(1).font = { bold: true };
  aba.views = [{ state: 'frozen', ySplit: 1 }];
  aba.autoFilter = { from: 'A1', to: `N${Math.max(1, aba.rowCount)}` };
  aba.eachRow(row => { row.alignment = { vertical: 'top', wrapText: true }; });
}

import {
  calcularCompetenciaMensal,
} from "./competencia.service.js";

import {
  gerarRelatorioMensal,
} from "./relatorio-mensal.service.js";

type CompetenciaMensal = ReturnType<
  typeof calcularCompetenciaMensal
>;

type DiaCompetencia =
  CompetenciaMensal["dias"][number];

const NOMES_MESES = [
  "JANEIRO", "FEVEREIRO", "MARÇO",
  "ABRIL", "MAIO", "JUNHO",
  "JULHO", "AGOSTO", "SETEMBRO",
  "OUTUBRO", "NOVEMBRO", "DEZEMBRO",
];

const CORES = {
  cinzaEscuro: "FF9E9E9E",
  cinzaCabecalho: "FFB7B7B7",
  cinzaClaro: "FFD9D9D9",
  cinzaTotal: "FFC9C9C9",
  preto: "FF000000",
  vermelho: "FFFF0000",
  amareloPendente: "FFFFF2CC",
  vermelhoAusente: "FFFCE4D6",
  azulAjuste: "FFDDEBF7",
};

const CARGA_220_MINUTOS = 220 * 60;
const JORNADA_PADRAO_MINUTOS = 8 * 60 + 48;

function horarioParaMinutos(
  horario: string | null | undefined
): number | null {
  if (!horario) return null;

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

  return saidaMinutos >= entradaMinutos
    ? saidaMinutos - entradaMinutos
    : saidaMinutos + 24 * 60 - entradaMinutos;
}

function calcularTotalRastreador(
  dia: DiaCompetencia
): number | null {
  const rastreador = dia.rastreador;
  if (!dia.ativoNaData) return null;

  if (!rastreador) return null;

  const possuiPeriodo1 = Boolean(
    rastreador.entrada1 && rastreador.saida1
  );
  const possuiPeriodo2 = Boolean(
    rastreador.entrada2 && rastreador.saida2
  );

  if (!possuiPeriodo1 && !possuiPeriodo2) {
    return 0;
  }

  return (
    calcularPeriodo(
      rastreador.entrada1,
      rastreador.saida1
    ) +
    calcularPeriodo(
      rastreador.entrada2,
      rastreador.saida2
    )
  );
}

function calcularDiferencaBatida(
  horarioSecullum: string | null | undefined,
  horarioRastreador: string | null | undefined
): number | null {
  const secullumMinutos =
    horarioParaMinutos(horarioSecullum);
  const rastreadorMinutos =
    horarioParaMinutos(horarioRastreador);

  if (
    secullumMinutos === null ||
    rastreadorMinutos === null
  ) {
    return null;
  }

  // Convenção da planilha manual:
  // batida = Secullum - Khronos.
  return secullumMinutos - rastreadorMinutos;
}

function formatarMinutosAssinados(
  totalMinutos: number
): string {
  const sinal = totalMinutos < 0 ? "-" : "";
  const absoluto = Math.abs(totalMinutos);
  const horas = Math.floor(absoluto / 60);
  const minutos = absoluto % 60;

  return (
    sinal +
    String(horas).padStart(2, "0") +
    ":" +
    String(minutos).padStart(2, "0")
  );
}

function formatarData(dataIso: string): string {
  const [ano, mes, dia] =
    dataIso.split("-").map(Number);
  const data = new Date(
    Date.UTC(ano, mes - 1, dia)
  );
  const nomesDias = [
    "Dom", "Seg", "Ter", "Qua",
    "Qui", "Sex", "Sáb",
  ];

  return (
    `${String(dia).padStart(2, "0")}/` +
    `${String(mes).padStart(2, "0")}/${ano} - ` +
    nomesDias[data.getUTCDay()]
  );
}

function obterDiaSemana(dataIso: string): number {
  const [ano, mes, dia] =
    dataIso.split("-").map(Number);

  return new Date(
    Date.UTC(ano, mes - 1, dia)
  ).getUTCDay();
}

function possuiBatidaSecullum(
  dia: DiaCompetencia
): boolean {
  return Boolean(
    dia.entrada1 || dia.saida1 ||
    dia.entrada2 || dia.saida2
  );
}

function possuiBatidaRastreador(
  dia: DiaCompetencia
): boolean {
  return Boolean(
    dia.rastreador?.entrada1 ||
    dia.rastreador?.saida1 ||
    dia.rastreador?.entrada2 ||
    dia.rastreador?.saida2
  );
}

function textoDiaSemExpediente(
  dia: DiaCompetencia
): string {
  const diaSemana = obterDiaSemana(dia.data);

  if (diaSemana === 0) {
    return "DESCANSO SEMANAL REMUNERADO";
  }

  if (diaSemana === 6) {
    return "COMPENSADO";
  }

  return (
    dia.descricaoCalendario
      ?.trim()
      .toUpperCase() ||
    "SEM EXPEDIENTE"
  );
}

function criarNomeAba(
  nomeFuncionario: string,
  nomesUsados: Set<string>
): string {
  const partes = nomeFuncionario
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const primeiroNome = partes[0] || "FUNCIONÁRIO";
  let base = primeiroNome
    .replace(/[\\/*?:\[\]]/g, "")
    .slice(0, 31);
  let nome = base;
  let indiceParte = 1;
  let contador = 2;

  while (
    nomesUsados.has(
      nome.toLocaleUpperCase("pt-BR")
    )
  ) {
    if (indiceParte < partes.length) {
      base = `${primeiroNome} ${partes[indiceParte]}`
        .replace(/[\\/*?:\[\]]/g, "")
        .slice(0, 31);
      indiceParte += 1;
      nome = base;
    } else {
      const sufixo = ` ${contador}`;
      nome =
        base.slice(0, 31 - sufixo.length) +
        sufixo;
      contador += 1;
    }
  }

  nomesUsados.add(
    nome.toLocaleUpperCase("pt-BR")
  );

  return nome;
}

function aplicarBordas(
  planilha: ExcelJS.Worksheet,
  linhaInicial: number,
  linhaFinal: number,
  colunaInicial: number,
  colunaFinal: number
): void {
  for (
    let linha = linhaInicial;
    linha <= linhaFinal;
    linha += 1
  ) {
    for (
      let coluna = colunaInicial;
      coluna <= colunaFinal;
      coluna += 1
    ) {
      planilha.getCell(linha, coluna).border = {
        top: {
          style: "thin",
          color: { argb: CORES.preto },
        },
        left: {
          style: "thin",
          color: { argb: CORES.preto },
        },
        bottom: {
          style: "thin",
          color: { argb: CORES.preto },
        },
        right: {
          style: "thin",
          color: { argb: CORES.preto },
        },
      };
    }
  }
}

function preencherHorario(
  celula: ExcelJS.Cell,
  horario: string | null | undefined
): void {
  const minutos = horarioParaMinutos(horario);

  if (minutos === null) {
    celula.value = null;
    return;
  }

  celula.value = minutos / (24 * 60);
  celula.numFmt = "hh:mm";
}

function preencherDuracao(
  celula: ExcelJS.Cell,
  minutos: number | null | undefined
): void {
  if (minutos === null || minutos === undefined) {
    celula.value = null;
    return;
  }

  if (minutos < 0) {
    celula.value = formatarMinutosAssinados(minutos);
    return;
  }

  celula.value = minutos / (24 * 60);
  celula.numFmt = "[h]:mm";
}

function preencherDiferenca(
  celula: ExcelJS.Cell,
  minutos: number | null | undefined
): void {
  if (minutos === null || minutos === undefined) {
    celula.value = null;
    return;
  }

  // Diferenças ficam como texto para o Excel
  // exibir corretamente também valores negativos.
  celula.value = formatarMinutosAssinados(minutos);

  if (minutos !== 0) {
    celula.font = {
      color: {
        argb:
          Math.abs(minutos) > 10
            ? CORES.vermelho
            : "FF9C6500",
      },
      bold: Math.abs(minutos) > 10,
    };
  }
}

function preencherTotalizador(
  planilha: ExcelJS.Worksheet,
  linha: number,
  descricao: string,
  minutos: number
): void {
  planilha.mergeCells(linha, 17, linha, 19);

  const descricaoCelula =
    planilha.getCell(linha, 17);
  descricaoCelula.value = descricao;
  descricaoCelula.font = { bold: true };
  descricaoCelula.alignment = {
    horizontal: "left",
    vertical: "middle",
  };

  const valorCelula =
    planilha.getCell(linha, 20);
  preencherDuracao(valorCelula, minutos);
  valorCelula.font = {
    bold: true,
    color: {
      argb:
        minutos < 0
          ? CORES.vermelho
          : CORES.preto,
    },
  };
  valorCelula.alignment = {
    horizontal: "center",
    vertical: "middle",
  };

  aplicarBordas(planilha, linha, linha, 17, 20);
}

function estilizarCelulaCabecalho(
  celula: ExcelJS.Cell,
  cor = CORES.cinzaCabecalho
): void {
  celula.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: cor },
  };
  celula.font = {
    bold: true,
    color: { argb: CORES.preto },
  };
  celula.alignment = {
    horizontal: "center",
    vertical: "middle",
    wrapText: true,
  };
}

function calcularTotais(
  competencia: CompetenciaMensal
) {
  const secullum =
    competencia.resumo.horasRegistradasMinutos;
  const rastreador = competencia.dias.reduce(
    (total, dia) =>
      total +
      (calcularTotalRastreador(dia) ?? 0),
    0
  );
  const cargaEfetiva =
    competencia.resumo.cargaObrigatoriaMinutos;

  return {
    secullum,
    rastreador,
    diferenca: rastreador - secullum,
    cargaEfetiva,
    saldo220: rastreador - CARGA_220_MINUTOS,
    saldoEfetivo: rastreador - cargaEfetiva,
  };
}

function criarPlanilhaResumo(
  workbook: ExcelJS.Workbook,
  competencias: CompetenciaMensal[],
  ano: number,
  mes: number
): void {
  const planilha = workbook.addWorksheet("RESUMO", {
    properties: { defaultRowHeight: 20 },
    views: [
      {
        state: "frozen",
        ySplit: 3,
        xSplit: 1,
        showGridLines: false,
      },
    ],
  });
  planilha.columns = [
    { width: 28 }, { width: 16 },
    { width: 16 }, { width: 16 },
    { width: 22 }, { width: 24 },
    { width: 14 }, { width: 20 },
    { width: 24 }, { width: 14 },
  ];

  planilha.mergeCells("A1:J1");
  const titulo = planilha.getCell("A1");
  titulo.value =
    "RESUMO DO DIÁRIO DE RASTREIO - " +
    `${NOMES_MESES[mes - 1]} ${ano}`;
  titulo.font = { bold: true, size: 20 };
  titulo.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: CORES.cinzaEscuro },
  };
  titulo.alignment = {
    horizontal: "center",
    vertical: "middle",
  };
  planilha.getRow(1).height = 34;

  const cabecalhos = [
    "FUNCIONÁRIOS",
    "SECULLUM",
    "RASTREADOR",
    "DIFERENÇA",
    "CARGA OBRIGATÓRIA 220H",
    "SALDO PARA 220H",
    "DIAS EM HAVER",
    "CARGA EFETIVA DO MÊS",
    "SALDO DA CARGA EFETIVA",
    "DIAS EM HAVER",
  ];

  const linhaCabecalho = planilha.getRow(3);
  linhaCabecalho.values = ["", ...cabecalhos];
  linhaCabecalho.height = 32;
  linhaCabecalho.eachCell((celula) => {
    estilizarCelulaCabecalho(celula);
  });

  competencias.forEach((competencia, indice) => {
    const linha = planilha.getRow(4 + indice);
    const totais = calcularTotais(competencia);

    linha.getCell(1).value =
      competencia.funcionario.nome;
    preencherDuracao(linha.getCell(2), totais.secullum);
    preencherDuracao(linha.getCell(3), totais.rastreador);
    preencherDiferenca(linha.getCell(4), totais.diferenca);
    preencherDuracao(
      linha.getCell(5),
      CARGA_220_MINUTOS
    );
    preencherDuracao(linha.getCell(6), totais.saldo220);
    linha.getCell(7).value = Number(
      (totais.saldo220 / JORNADA_PADRAO_MINUTOS)
        .toFixed(1)
    );
    preencherDuracao(
      linha.getCell(8),
      totais.cargaEfetiva
    );
    preencherDuracao(
      linha.getCell(9),
      totais.saldoEfetivo
    );
    linha.getCell(10).value = Number(
      (totais.saldoEfetivo / JORNADA_PADRAO_MINUTOS)
        .toFixed(1)
    );

    linha.eachCell((celula, coluna) => {
      celula.alignment = {
        horizontal: coluna === 1 ? "left" : "center",
        vertical: "middle",
      };
      if (coluna === 1) celula.font = { bold: true };
      if (indice % 2 === 0) {
        celula.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: CORES.cinzaClaro },
        };
      }
    });
  });

  const ultimaLinha = Math.max(3, 3 + competencias.length);
  aplicarBordas(planilha, 1, ultimaLinha, 1, 10);

  planilha.pageSetup = {
    orientation: "landscape",
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.25, right: 0.25,
      top: 0.35, bottom: 0.35,
      header: 0.2, footer: 0.2,
    },
  };
  planilha.headerFooter = {
    oddFooter:
      "LJ Core - Relatório Secullum x Khronos | Página &P de &N",
  };
}

function criarPlanilhaTotalEfetivo(
  workbook: ExcelJS.Workbook,
  competencia: CompetenciaMensal
): void {
  const planilha = workbook.addWorksheet("TOTAL EFETIVO", {
    properties: { defaultRowHeight: 20 },
  });
  planilha.columns = [
    { width: 22 }, { width: 14 },
    { width: 14 }, { width: 14 },
    { width: 14 }, { width: 14 },
  ];

  planilha.mergeCells("A1:F1");
  planilha.getCell("A1").value = "CARGA EFETIVA DO MÊS";
  planilha.getCell("A1").font = { bold: true, size: 16 };
  planilha.getCell("A1").fill = {
    type: "pattern", pattern: "solid",
    fgColor: { argb: CORES.cinzaEscuro },
  };
  planilha.getCell("A1").alignment = {
    horizontal: "center",
  };

  planilha.mergeCells("A2:A3");
  planilha.mergeCells("B2:F2");
  planilha.getCell("A2").value = "DATA";
  planilha.getCell("B2").value = "JORNADA PADRÃO";
  estilizarCelulaCabecalho(planilha.getCell("A2"));
  estilizarCelulaCabecalho(planilha.getCell("B2"));

  ["ENTRADA", "SAÍDA", "ENTRADA", "SAÍDA", "TOTAL"]
    .forEach((cabecalho, indice) => {
      const celula = planilha.getCell(3, 2 + indice);
      celula.value = cabecalho;
      estilizarCelulaCabecalho(celula, CORES.cinzaClaro);
    });

  competencia.dias.forEach((dia, indice) => {
    const linha = 4 + indice;
    planilha.getCell(linha, 1).value = formatarData(dia.data);

    if (dia.cargaObrigatoriaMinutos === 0) {
      planilha.mergeCells(linha, 2, linha, 5);
      planilha.getCell(linha, 2).value =
        textoDiaSemExpediente(dia);
      planilha.getCell(linha, 2).alignment = {
        horizontal: "center",
      };
      preencherDuracao(planilha.getCell(linha, 6), 0);
    } else {
      preencherHorario(planilha.getCell(linha, 2), "07:30");
      preencherHorario(planilha.getCell(linha, 3), "11:48");
      preencherHorario(planilha.getCell(linha, 4), "13:30");
      preencherHorario(planilha.getCell(linha, 5), "18:00");
      preencherDuracao(
        planilha.getCell(linha, 6),
        dia.cargaObrigatoriaMinutos
      );
    }
  });

  const linhaTotal = 4 + competencia.dias.length;
  planilha.mergeCells(linhaTotal, 1, linhaTotal, 5);
  planilha.getCell(linhaTotal, 1).value =
    "TOTAL DA CARGA EFETIVA DO MÊS:";
  planilha.getCell(linhaTotal, 1).alignment = {
    horizontal: "center",
  };
  preencherDuracao(
    planilha.getCell(linhaTotal, 6),
    competencia.resumo.cargaObrigatoriaMinutos
  );

  for (let coluna = 1; coluna <= 6; coluna += 1) {
    const celula = planilha.getCell(linhaTotal, coluna);
    celula.fill = {
      type: "pattern", pattern: "solid",
      fgColor: { argb: CORES.cinzaTotal },
    };
    celula.font = { bold: true };
  }

  aplicarBordas(planilha, 1, linhaTotal, 1, 6);
  planilha.views = [
    {
      state: "frozen",
      ySplit: 3,
      xSplit: 1,
      showGridLines: false,
    },
  ];
}

function criarPlanilhaFuncionario(
  workbook: ExcelJS.Workbook,
  competencia: CompetenciaMensal,
  nomeAba: string
): void {
  const planilha = workbook.addWorksheet(nomeAba, {
    properties: { defaultRowHeight: 20 },
  });
  planilha.columns = [
    { width: 22 },
    ...Array.from({ length: 15 }, () => ({ width: 12 })),
    { width: 22 }, { width: 16 },
    { width: 16 }, { width: 16 },
  ];

  planilha.mergeCells("A1:P1");
  planilha.getCell("A1").value = "CONFERÊNCIA PONTO";
  planilha.getCell("A1").fill = {
    type: "pattern", pattern: "solid",
    fgColor: { argb: CORES.cinzaEscuro },
  };
  planilha.getCell("A1").font = { bold: true, size: 16 };
  planilha.getCell("A1").alignment = {
    horizontal: "center", vertical: "middle",
  };
  planilha.getRow(1).height = 28;

  planilha.getCell("A3").value = "NOME:";
  planilha.getCell("A3").font = { bold: true };
  planilha.getCell("A3").alignment = { horizontal: "center" };
  planilha.mergeCells("B3:P3");
  planilha.getCell("B3").value = competencia.funcionario.nome;
  planilha.getCell("B3").font = { bold: true };
  planilha.getCell("B3").alignment = { horizontal: "center" };

  planilha.mergeCells("A4:A5");
  planilha.mergeCells("B4:F4");
  planilha.mergeCells("G4:K4");
  planilha.mergeCells("L4:P4");
  planilha.mergeCells("Q4:T4");
  planilha.getCell("A4").value = "DATA";
  planilha.getCell("B4").value = "SISTEMA SECULLUM";
  planilha.getCell("G4").value = "RASTREADOR KHRONOS";
  planilha.getCell("L4").value = "DIFERENÇA";
  planilha.getCell("Q4").value = "TOTALIZADOR EFETIVO";
  ["A4", "B4", "G4", "L4", "Q4"].forEach((endereco) => {
    estilizarCelulaCabecalho(planilha.getCell(endereco));
  });

  const subcabecalhos = [
    "ENTRADA", "SAÍDA", "ENTRADA", "SAÍDA", "TOTAL",
    "ENTRADA", "SAÍDA", "ENTRADA", "SAÍDA", "TOTAL",
    "ENTRADA", "SAÍDA", "ENTRADA", "SAÍDA", "TOTAL",
  ];
  subcabecalhos.forEach((cabecalho, indice) => {
    const celula = planilha.getCell(5, 2 + indice);
    celula.value = cabecalho;
    estilizarCelulaCabecalho(celula, CORES.cinzaClaro);
  });

  const totais = calcularTotais(competencia);
  preencherTotalizador(
    planilha, 5,
    "CARGA HORÁRIA OBRIGATÓRIA 220H:",
    CARGA_220_MINUTOS
  );
  preencherTotalizador(
    planilha, 6,
    "CARGA HORÁRIA REGISTRADA:",
    totais.secullum
  );
  preencherTotalizador(
    planilha, 7,
    "CARGA HORÁRIA PELO RASTREADOR:",
    totais.rastreador
  );
  preencherTotalizador(
    planilha, 8,
    "DIFERENÇA RASTREADOR - SECULLUM:",
    totais.diferenca
  );

  planilha.mergeCells("Q10:T10");
  planilha.getCell("Q10").value =
    "TOTALIZADOR DA CARGA EFETIVA";
  estilizarCelulaCabecalho(planilha.getCell("Q10"));
  preencherTotalizador(
    planilha, 11,
    "CARGA EFETIVA DO MÊS:",
    totais.cargaEfetiva
  );
  preencherTotalizador(
    planilha, 12,
    "CARGA HORÁRIA REGISTRADA:",
    totais.secullum
  );
  preencherTotalizador(
    planilha, 13,
    "CARGA HORÁRIA PELO RASTREADOR:",
    totais.rastreador
  );
  preencherTotalizador(
    planilha, 14,
    "SALDO DO RASTREADOR:",
    totais.saldoEfetivo
  );

  competencia.dias.forEach((dia, indice) => {
    const numeroLinha = 6 + indice;
    const linha = planilha.getRow(numeroLinha);
    linha.getCell(1).value = formatarData(dia.data);

    const semExpediente =
      dia.cargaObrigatoriaMinutos === 0 &&
      !possuiBatidaSecullum(dia) &&
      !possuiBatidaRastreador(dia);

    if (semExpediente) {
      const texto = textoDiaSemExpediente(dia);
      planilha.mergeCells(numeroLinha, 2, numeroLinha, 5);
      planilha.mergeCells(numeroLinha, 7, numeroLinha, 10);
      planilha.mergeCells(numeroLinha, 12, numeroLinha, 15);
      linha.getCell(2).value = texto;
      linha.getCell(7).value = texto;
      linha.getCell(12).value = texto;
      [2, 7, 12].forEach((coluna) => {
        linha.getCell(coluna).font = { bold: true };
        linha.getCell(coluna).alignment = {
          horizontal: "center",
        };
      });
      preencherDuracao(linha.getCell(6), 0);
      preencherDuracao(linha.getCell(11), 0);
      preencherDiferenca(linha.getCell(16), 0);
      return;
    }

    preencherHorario(linha.getCell(2), dia.entrada1);
    preencherHorario(linha.getCell(3), dia.saida1);
    preencherHorario(linha.getCell(4), dia.entrada2);
    preencherHorario(linha.getCell(5), dia.saida2);
    preencherDuracao(
      linha.getCell(6),
      dia.horasRegistradasMinutos
    );

    preencherHorario(
      linha.getCell(7),
      dia.rastreador?.entrada1
    );
    preencherHorario(
      linha.getCell(8),
      dia.rastreador?.saida1
    );
    preencherHorario(
      linha.getCell(9),
      dia.rastreador?.entrada2
    );
    preencherHorario(
      linha.getCell(10),
      dia.rastreador?.saida2
    );

    const totalRastreadorDia =
      calcularTotalRastreador(dia);
    preencherDuracao(linha.getCell(11), totalRastreadorDia);
    preencherDiferenca(
      linha.getCell(12),
      calcularDiferencaBatida(
        dia.entrada1,
        dia.rastreador?.entrada1
      )
    );
    preencherDiferenca(
      linha.getCell(13),
      calcularDiferencaBatida(
        dia.saida1,
        dia.rastreador?.saida1
      )
    );
    preencherDiferenca(
      linha.getCell(14),
      calcularDiferencaBatida(
        dia.entrada2,
        dia.rastreador?.entrada2
      )
    );
    preencherDiferenca(
      linha.getCell(15),
      calcularDiferencaBatida(
        dia.saida2,
        dia.rastreador?.saida2
      )
    );
    preencherDiferenca(
      linha.getCell(16),
      totalRastreadorDia === null
        ? null
        : totalRastreadorDia -
          dia.horasRegistradasMinutos
    );

    if (dia.rastreador && !dia.rastreador.conferido) {
      for (let coluna = 7; coluna <= 11; coluna += 1) {
        linha.getCell(coluna).fill = {
          type: "pattern", pattern: "solid",
          fgColor: { argb: CORES.amareloPendente },
        };
      }
      linha.getCell(7).note =
        "Jornada salva, mas ainda pendente de conferência.";
    } else if (dia.rastreador?.possuiAjuste) {
      for (let coluna = 7; coluna <= 11; coluna += 1) {
        linha.getCell(coluna).fill = {
          type: "pattern", pattern: "solid",
          fgColor: { argb: CORES.azulAjuste },
        };
      }
      linha.getCell(7).note =
        "Horários com ajuste individual do funcionário.";
    } else if (
      dia.cargaObrigatoriaMinutos > 0 &&
      !dia.rastreador
    ) {
      for (let coluna = 7; coluna <= 11; coluna += 1) {
        linha.getCell(coluna).fill = {
          type: "pattern", pattern: "solid",
          fgColor: { argb: CORES.vermelhoAusente },
        };
      }
      linha.getCell(7).note =
        "Nenhuma jornada do rastreador foi encontrada para esta data.";
    }

    linha.alignment = { vertical: "middle" };
  });

  const linhaTotal = 6 + competencia.dias.length;
  planilha.mergeCells(linhaTotal, 1, linhaTotal, 5);
  planilha.getCell(linhaTotal, 1).value =
    "TOTAL DE HORAS TRABALHADAS NO MÊS:";
  preencherDuracao(
    planilha.getCell(linhaTotal, 6),
    totais.secullum
  );
  planilha.mergeCells(linhaTotal, 7, linhaTotal, 10);
  planilha.getCell(linhaTotal, 7).value = "TOTAL RASTREADOR:";
  preencherDuracao(
    planilha.getCell(linhaTotal, 11),
    totais.rastreador
  );
  planilha.mergeCells(linhaTotal, 12, linhaTotal, 15);
  planilha.getCell(linhaTotal, 12).value = "TOTAL DIFERENÇA:";
  preencherDiferenca(
    planilha.getCell(linhaTotal, 16),
    totais.diferenca
  );

  for (let coluna = 1; coluna <= 16; coluna += 1) {
    const celula = planilha.getCell(linhaTotal, coluna);
    celula.fill = {
      type: "pattern", pattern: "solid",
      fgColor: { argb: CORES.cinzaTotal },
    };
    celula.font = { ...celula.font, bold: true };
    celula.alignment = {
      horizontal: "center", vertical: "middle",
    };
  }

  aplicarBordas(planilha, 1, linhaTotal, 1, 16);
  aplicarBordas(planilha, 3, 14, 17, 20);
  planilha.views = [
    {
      state: "frozen",
      ySplit: 5,
      xSplit: 1,
      showGridLines: false,
    },
  ];
  planilha.pageSetup = {
    orientation: "landscape",
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
    printTitlesRow: "1:5",
    margins: {
      left: 0.2, right: 0.2,
      top: 0.3, bottom: 0.3,
      header: 0.15, footer: 0.15,
    },
  };
  planilha.headerFooter = {
    oddFooter:
      `${competencia.funcionario.nome} | Página &P de &N`,
  };
}

export async function gerarExcelRelatorioMensal(
  ano: number,
  mes: number
): Promise<Buffer> {
  const relatorio = gerarRelatorioMensal(ano, mes);

  const funcionariosRastreador =
    relatorio.itens.filter(
      (item) => item.usaRastreador && !item.erro
    );

  const competencias = funcionariosRastreador.map(
    (item) =>
      calcularCompetenciaMensal(
        item.funcionarioId,
        ano,
        mes,
        relatorio.competencia.dataCorte
      )
  );

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "LJ Core";
  workbook.company = "LJ Core";
  workbook.created = new Date();
  workbook.modified = new Date();

  criarPlanilhaResumo(workbook, competencias, ano, mes);

  if (competencias.length > 0) {
    criarPlanilhaTotalEfetivo(workbook, competencias[0]);
  }

  const nomesUsados = new Set<string>([
    "RESUMO",
    "TOTAL EFETIVO",
    "ESCALAÇÕES",
  ]);

  for (const competencia of competencias) {
    const nomeAba = criarNomeAba(
      competencia.funcionario.nome,
      nomesUsados
    );
    criarPlanilhaFuncionario(
      workbook,
      competencia,
      nomeAba
    );
  }

  if (competencias.length === 0) {
    const resumo = workbook.getWorksheet("RESUMO");
    if (resumo) {
      resumo.mergeCells("A5:J7");
      resumo.getCell("A5").value =
        "Nenhum funcionário ativo com Secullum e rastreador foi encontrado nesta competência.";
      resumo.getCell("A5").alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
    }
  }

  criarPlanilhaEscalacoes(workbook, ano, mes);
  const conteudo = await workbook.xlsx.writeBuffer();
  return Buffer.from(conteudo);
}
