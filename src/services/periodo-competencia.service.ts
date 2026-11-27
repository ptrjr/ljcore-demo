// Datas civis: UTC apenas para aritmética, sem conversão de fuso.
export function periodoCompetencia(ano: number, mes: number) {
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100 || !Number.isInteger(mes) || mes < 1 || mes > 12) throw new Error("Competência inválida.");
  const iso = (data: Date) => data.toISOString().slice(0, 10);
  const periodoInicio = iso(new Date(Date.UTC(ano, mes - 2, 25)));
  const periodoFim = iso(new Date(Date.UTC(ano, mes - 1, 24)));
  return { periodoInicio, periodoFim, faixas: [
    { inicio: periodoInicio, fim: iso(new Date(Date.UTC(ano, mes - 1, 0))) },
    { inicio: iso(new Date(Date.UTC(ano, mes - 1, 1))), fim: periodoFim },
  ] };
}

// Equivalentes SQL para as proteções persistentes. Mantidos neste único módulo.
export const inicioCompetenciaSQL = "date(printf('%04d-%02d-25',fm.ano,fm.mes),'-1 month')";
export const fimCompetenciaSQL = "printf('%04d-%02d-24',fm.ano,fm.mes)";
