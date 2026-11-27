import { database } from "../database/database.js";

type TipoExcecao =
  | "FERIADO"
  | "FOLGA_COMPENSADA"
  | "DIA_UTIL_EXCEPCIONAL"
  | "OUTRO";

interface ExcecaoCalendario {
  data: string;
  tipo: TipoExcecao;
  descricao: string;
  cargaObrigatoriaMinutos: number;
}

interface DiaCalendario {
  data: string;
  diaSemana: string;
  tipo: string;
  descricao: string | null;
  cargaObrigatoriaMinutos: number;
  cargaObrigatoriaFormatada: string;
}

const nomesDias = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

function formatarMinutos(totalMinutos: number): string {
  const horas = Math.floor(totalMinutos / 60);
  const minutos = totalMinutos % 60;

  return `${String(horas).padStart(2, "0")}:${String(
    minutos
  ).padStart(2, "0")}`;
}

function formatarDataIso(data: Date): string {
  const ano = data.getUTCFullYear();
  const mes = String(data.getUTCMonth() + 1).padStart(2, "0");
  const dia = String(data.getUTCDate()).padStart(2, "0");

  return `${ano}-${mes}-${dia}`;
}

export function salvarExcecaoCalendario(
  excecao: ExcecaoCalendario
): void {
  database
    .prepare(`
      INSERT INTO excecoes_calendario (
        data,
        tipo,
        descricao,
        carga_obrigatoria_minutos
      )
      VALUES (?, ?, ?, ?)

      ON CONFLICT(data) DO UPDATE SET
        tipo = excluded.tipo,
        descricao = excluded.descricao,
        carga_obrigatoria_minutos =
          excluded.carga_obrigatoria_minutos,
        atualizado_em = CURRENT_TIMESTAMP
    `)
    .run(
      excecao.data,
      excecao.tipo,
      excecao.descricao,
      excecao.cargaObrigatoriaMinutos
    );
}

export function calcularCalendarioMensal(
  ano: number,
  mes: number
): {
  ano: number;
  mes: number;
  jornadaDiariaMinutos: number;
  jornadaDiariaFormatada: string;
  diasUteis: number;
  cargaObrigatoriaMinutos: number;
  cargaObrigatoriaFormatada: string;
  dias: DiaCalendario[];
} {
  const configuracao = database
    .prepare(`
      SELECT valor
      FROM configuracoes
      WHERE chave = 'jornada_diaria_minutos'
    `)
    .get() as { valor: string } | undefined;

  const jornadaDiariaMinutos = Number(
    configuracao?.valor ?? 528
  );

  const inicio = `${ano}-${String(mes).padStart(2, "0")}-01`;

  const ultimoDia = new Date(
    Date.UTC(ano, mes, 0)
  ).getUTCDate();

  const fim = `${ano}-${String(mes).padStart(2, "0")}-${String(
    ultimoDia
  ).padStart(2, "0")}`;

  const excecoes = database
    .prepare(`
      SELECT
        data,
        tipo,
        descricao,
        carga_obrigatoria_minutos AS cargaObrigatoriaMinutos
      FROM excecoes_calendario
      WHERE data BETWEEN ? AND ?
    `)
    .all(inicio, fim) as unknown as ExcecaoCalendario[];

  const excecoesPorData = new Map(
    excecoes.map((excecao) => [excecao.data, excecao])
  );

  const dias: DiaCalendario[] = [];

  for (let dia = 1; dia <= ultimoDia; dia++) {
    const data = new Date(Date.UTC(ano, mes - 1, dia));
    const dataIso = formatarDataIso(data);
    const numeroDiaSemana = data.getUTCDay();

    const fimDeSemana =
      numeroDiaSemana === 0 || numeroDiaSemana === 6;

    const excecao = excecoesPorData.get(dataIso);

    const cargaObrigatoriaMinutos = excecao
      ? excecao.cargaObrigatoriaMinutos
      : fimDeSemana
        ? 0
        : jornadaDiariaMinutos;

    dias.push({
      data: dataIso,
      diaSemana: nomesDias[numeroDiaSemana],
      tipo: excecao
        ? excecao.tipo
        : fimDeSemana
          ? "FIM_DE_SEMANA"
          : "DIA_UTIL",
      descricao: excecao?.descricao ?? null,
      cargaObrigatoriaMinutos,
      cargaObrigatoriaFormatada: formatarMinutos(
        cargaObrigatoriaMinutos
      ),
    });
  }

  const cargaObrigatoriaMinutos = dias.reduce(
    (total, dia) => total + dia.cargaObrigatoriaMinutos,
    0
  );

  const diasUteis = dias.filter(
    (dia) => dia.cargaObrigatoriaMinutos > 0
  ).length;

  return {
    ano,
    mes,
    jornadaDiariaMinutos,
    jornadaDiariaFormatada: formatarMinutos(
      jornadaDiariaMinutos
    ),
    diasUteis,
    cargaObrigatoriaMinutos,
    cargaObrigatoriaFormatada: formatarMinutos(
      cargaObrigatoriaMinutos
    ),
    dias,
  };
}

export function obterJornadaDiaria(): {
  minutos: number;
  formatada: string;
} {
  const configuracao = database
    .prepare(`
      SELECT valor
      FROM configuracoes
      WHERE chave = 'jornada_diaria_minutos'
    `)
    .get() as { valor: string } | undefined;

  const minutos = Number(configuracao?.valor ?? 528);

  return {
    minutos,
    formatada: formatarMinutos(minutos),
  };
}

export function atualizarJornadaDiaria(
  minutos: number
): void {
  database
    .prepare(`
      INSERT INTO configuracoes (
        chave,
        valor,
        atualizado_em
      )
      VALUES (
        'jornada_diaria_minutos',
        ?,
        CURRENT_TIMESTAMP
      )

      ON CONFLICT(chave) DO UPDATE SET
        valor = excluded.valor,
        atualizado_em = CURRENT_TIMESTAMP
    `)
    .run(String(minutos));
}

export function listarExcecoesCalendario(
  ano: number
): ExcecaoCalendario[] {
  return database
    .prepare(`
      SELECT
        data,
        tipo,
        descricao,
        carga_obrigatoria_minutos AS cargaObrigatoriaMinutos
      FROM excecoes_calendario
      WHERE data BETWEEN ? AND ?
      ORDER BY data
    `)
    .all(
      `${ano}-01-01`,
      `${ano}-12-31`
    ) as unknown as ExcecaoCalendario[];
}

export function excluirExcecaoCalendario(
  data: string
): boolean {
  const resultado = database
    .prepare(`
      DELETE FROM excecoes_calendario
      WHERE data = ?
    `)
    .run(data);

  return resultado.changes > 0;
}