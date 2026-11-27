import { listarContratos, contratoValidoNaData, tipoForaContrato } from "./contrato-funcionario.service.js";
import { createHash } from "node:crypto";
import { database } from "../database/database.js";
import { dataContratoValida, periodoCompetencia } from "./contrato-funcionario.service.js";
import { sqlSucessoraNaTroca } from "../database/troca-escalacao.repository.js";

export interface DecisaoEvidencia {
  id: number;
  decisao: "CONFIRMAR_FORA_CONTRATO" | "MANTER_PENDENTE";
  observacao: string;
  responsavel: string;
  criadoEm: string;
  revisao: string;
}

export function estadoEvidenciaContrato(funcionarioId: number, data: string) {
  if (!Number.isSafeInteger(funcionarioId) || funcionarioId <= 0 || !dataContratoValida(data)) throw new Error("Funcionário ou data inválidos.");
  const contratos=listarContratos(funcionarioId);
  const validos=contratos.filter(c=>(!c.admissao||c.admissao<=data)&&(!c.desligamento||c.desligamento>=data));
  const anterior=[...contratos].filter(c=>c.desligamento&&c.desligamento<data).sort((a,b)=>b.desligamento!.localeCompare(a.desligamento!))[0];
  const proximo=contratos.filter(c=>c.admissao&&c.admissao>data).sort((a,b)=>a.admissao!.localeCompare(b.admissao!))[0];
  const contrato=(validos.length?validos:[anterior,proximo].filter(c=>c!==undefined)).map(c=>({admissao:c.admissao,desligamento:c.desligamento}));
  const foraContrato = !contratoValidoNaData(funcionarioId,data);
  const marcacoes = database.prepare(`SELECT entrada_1, saida_1, entrada_2, saida_2, entrada_3, saida_3,
    entrada_1_original, saida_1_original, entrada_2_original, saida_2_original, entrada_3_original, saida_3_original,
    horas_normais_minutos, horas_extras_minutos FROM marcacoes_secullum WHERE funcionario_id=? AND data=? ORDER BY id`)
    .all(funcionarioId, data);
  const jornadas = database.prepare(`SELECT j.id, a.id AS ajusteId,
    COALESCE(a.entrada_1,j.entrada_1) AS entrada_1, COALESCE(a.saida_1,j.saida_1) AS saida_1,
    COALESCE(a.entrada_2,j.entrada_2) AS entrada_2, COALESCE(a.saida_2,j.saida_2) AS saida_2,
    COALESCE(a.conferido,j.conferido) AS conferido
    FROM jornadas_rastreador j JOIN formacoes_equipe f ON f.id=j.formacao_id
    LEFT JOIN ajustes_rastreador_funcionario a ON a.jornada_rastreador_id=j.id AND a.funcionario_id=?
    WHERE j.data=? AND f.situacao_execucao<>'CANCELADA' AND j.data>=f.data_inicio
      AND (f.data_fim IS NULL OR j.data<=f.data_fim)
      AND (f.lider_id=? OR EXISTS (SELECT 1 FROM integrantes_formacao i WHERE i.formacao_id=f.id AND i.funcionario_id=?))
      AND NOT (${sqlSucessoraNaTroca("f", "j.data", `sucessora.lider_id=? OR EXISTS (
        SELECT 1 FROM integrantes_formacao novo WHERE novo.formacao_id=sucessora.id AND novo.funcionario_id=?)`)})
    ORDER BY j.id DESC LIMIT 1`).all(funcionarioId, data, funcionarioId, funcionarioId, funcionarioId, funcionarioId);
  const temEvidencia = marcacoes.some(m => Object.values(m).some(v => typeof v === "string" && /^\d{2}:\d{2}$/.test(v))
    || Number(m.horas_normais_minutos) > 0 || Number(m.horas_extras_minutos) > 0)
    || jornadas.some(j => [j.entrada_1, j.saida_1, j.entrada_2, j.saida_2].some(Boolean));
  const revisao = createHash("sha256").update(JSON.stringify({ contrato, marcacoes, jornadas })).digest("hex");
  const historico = database.prepare(`SELECT id, decisao, observacao, responsavel, revisao, criado_em AS criadoEm
    FROM decisoes_evidencias_contrato WHERE funcionario_id=? AND data=? ORDER BY id DESC`).all(funcionarioId, data) as unknown as DecisaoEvidencia[];
  const ultima = historico[0];
  return { foraContrato: Boolean(foraContrato), temEvidencia, revisao, historico,
    conferida: Boolean(foraContrato && temEvidencia && ultima?.revisao === revisao && ultima.decisao === "CONFIRMAR_FORA_CONTRATO") };
}

export function registrarDecisaoEvidencia(funcionarioId: number, data: string, dados: {
  decisao?: unknown; observacao?: unknown; confirmar?: unknown; revisao?: unknown;
}) {
  if (!Number.isSafeInteger(funcionarioId) || funcionarioId <= 0 || !dataContratoValida(data)) throw new Error("Funcionário ou data inválidos.");
  if (!["CONFIRMAR_FORA_CONTRATO", "MANTER_PENDENTE"].includes(String(dados.decisao))) throw new Error("Escolha uma decisão válida.");
  if (typeof dados.observacao !== "string" || !dados.observacao.trim() || dados.observacao.trim().length > 2000) throw new Error("Informe uma observação de até 2000 caracteres.");
  // Evita que o campo livre se torne um canal de exposição de identificadores/segredos.
  if (/(?:\d[.\s/-]*){11}|\b(?:cpf|pis|token|senha|bearer)\b/i.test(dados.observacao)) throw new Error("A observação não deve conter identificadores pessoais ou credenciais.");
  if (dados.decisao === "CONFIRMAR_FORA_CONTRATO" && dados.confirmar !== true) throw new Error("Confirme explicitamente que a evidência continuará fora dos cálculos.");
  database.exec("BEGIN IMMEDIATE");
  try {
    const atual = estadoEvidenciaContrato(funcionarioId, data);
    if (!atual.foraContrato || !atual.temEvidencia) throw new Error("Só é possível conferir evidência existente em dia fora do contrato.");
    if (dados.revisao !== atual.revisao) throw new Error("As evidências ou o contrato mudaram. Recarregue antes de conferir.");
    const fechamentos = database.prepare("SELECT ano, mes FROM fechamentos_mensais WHERE funcionario_id=?").all(funcionarioId) as unknown as { ano: number; mes: number }[];
    if (fechamentos.some(f => { const p = periodoCompetencia(f.ano, f.mes); return data >= p.periodoInicio && data <= p.periodoFim; })) {
      throw new Error("Esta competência já está fechada. O histórico será preservado.");
    }
    database.prepare(`INSERT INTO decisoes_evidencias_contrato (funcionario_id,data,decisao,observacao,responsavel,revisao)
      VALUES (?,?,?,?,?,?)`).run(funcionarioId, data, String(dados.decisao), dados.observacao.trim(), "RH — operação local", atual.revisao);
    const resultado = estadoEvidenciaContrato(funcionarioId, data);
    database.exec("COMMIT");
    return resultado;
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}

export function listarEvidenciasContratoPendentes(funcionarioId: number, inicio: string, fim: string) {
  const evidencias: Array<{ data: string; tipo: string }> = [];
  for (const dia = new Date(`${inicio}T12:00:00Z`); dia.toISOString().slice(0, 10) <= fim; dia.setUTCDate(dia.getUTCDate() + 1)) {
    const data = dia.toISOString().slice(0, 10), estado = estadoEvidenciaContrato(funcionarioId, data);
    if (estado.foraContrato && estado.temEvidencia && !estado.conferida) {
      const contrato = database.prepare("SELECT desligamento FROM funcionarios WHERE id=?").get(funcionarioId) as { desligamento: string | null };
      evidencias.push({ data, tipo: tipoForaContrato(funcionarioId, data) });
    }
  }
  return evidencias;
}
