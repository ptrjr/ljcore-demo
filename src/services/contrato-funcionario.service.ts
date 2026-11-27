import { database } from "../database/database.js";

export { periodoCompetencia } from "./periodo-competencia.service.js";

export function listarContratos(funcionarioId: number) {
  return database.prepare(`SELECT id,admissao,desligamento,origem,revisao_necessaria AS revisaoNecessaria
    FROM contratos_funcionario WHERE funcionario_id=? ORDER BY admissao,id`).all(funcionarioId) as unknown as
    Array<{id:number; admissao:string|null; desligamento:string|null; origem:string; revisaoNecessaria:number}>;
}

export function contratoValidoNaData(funcionarioId: number, data: string): boolean {
  return listarContratos(funcionarioId).some(c => (!c.admissao || data >= c.admissao) && (!c.desligamento || data <= c.desligamento));
}

export function faixasContratuaisFuncionario(funcionarioId: number, faixas: Array<{inicio:string;fim:string}>) {
  return listarContratos(funcionarioId).flatMap(c => recortarFaixasContrato(faixas,c.admissao,c.desligamento));
}

export function tipoForaContrato(funcionarioId: number, data: string) {
  const contratos = listarContratos(funcionarioId);
  if (contratos.some(c => c.desligamento && c.desligamento < data) && contratos.some(c => c.admissao && c.admissao > data)) return "INTERVALO_ENTRE_CONTRATOS";
  return contratos.some(c => c.desligamento && c.desligamento < data) ? "APOS_DESLIGAMENTO" : "ANTES_ADMISSAO";
}

export function dataContratoValida(data: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(data) && !Number.isNaN(Date.parse(`${data}T12:00:00Z`))
    && new Date(`${data}T12:00:00Z`).toISOString().slice(0, 10) === data;
}

export function recortarFaixasContrato(
  faixas: Array<{ inicio: string; fim: string }>, admissao: string | null, desligamento: string | null
): Array<{ inicio: string; fim: string }> {
  if ([admissao, desligamento].some(data => data !== null && !dataContratoValida(data))
    || (admissao && desligamento && admissao > desligamento)) throw new Error("Datas contratuais inválidas. Atualize e confira o cadastro antes de sincronizar.");
  return faixas.map(faixa => ({ inicio: admissao && admissao > faixa.inicio ? admissao : faixa.inicio,
    fim: desligamento && desligamento < faixa.fim ? desligamento : faixa.fim }))
    .filter(faixa => faixa.inicio <= faixa.fim);
}

export function listarEvidenciasForaContrato(funcionarioId: number, inicio: string, fim: string) {
  return database.prepare(`SELECT DISTINCT m.data,
    CASE WHEN f.desligamento IS NOT NULL AND m.data > f.desligamento THEN 'APOS_DESLIGAMENTO' ELSE 'ANTES_ADMISSAO' END AS tipo
    FROM marcacoes_secullum m JOIN funcionarios f ON f.id=m.funcionario_id
    WHERE f.id=? AND m.data BETWEEN ? AND ?
      AND NOT EXISTS(SELECT 1 FROM contratos_funcionario c WHERE c.funcionario_id=f.id AND (c.admissao IS NULL OR c.admissao<=m.data) AND (c.desligamento IS NULL OR c.desligamento>=m.data))
      AND (COALESCE(m.horas_normais_minutos,0)>0 OR COALESCE(m.horas_extras_minutos,0)>0
        OR COALESCE(m.entrada_1_original,m.entrada_1,'') GLOB '[0-9][0-9]:[0-9][0-9]'
        OR COALESCE(m.saida_1_original,m.saida_1,'') GLOB '[0-9][0-9]:[0-9][0-9]'
        OR COALESCE(m.entrada_2_original,m.entrada_2,'') GLOB '[0-9][0-9]:[0-9][0-9]'
        OR COALESCE(m.saida_2_original,m.saida_2,'') GLOB '[0-9][0-9]:[0-9][0-9]'
        OR COALESCE(m.entrada_3_original,m.entrada_3,'') GLOB '[0-9][0-9]:[0-9][0-9]'
        OR COALESCE(m.saida_3_original,m.saida_3,'') GLOB '[0-9][0-9]:[0-9][0-9]') ORDER BY m.data`)
    .all(funcionarioId, inicio, fim) as unknown as Array<{data: string; tipo: string}>;
}
