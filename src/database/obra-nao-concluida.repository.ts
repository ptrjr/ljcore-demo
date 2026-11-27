import { database } from "./database.js";
import { fluxoDaObra } from "./fluxo-obra.repository.js";

export interface ObraNaoConcluida {
  historicoResumo: string | null;
  tipoExecucao: string;
  resultadoEtapa: string | null;
  obraId: number;
  formacaoId: number;
  nome: string | null;
  servico: string;
  servicos: Array<{ nome: string; quantidade: number }> | undefined;
  contratante: string;
  localizacaoNome: string | null;
  localizacaoUrl: string | null;
  observacoes: string | null;
  dataInicio: string;
  dataFimPrevista: string;
  encerradaEm: string;
  obraPlanejadaId: number | null;
  tentativas: Array<{ formacaoId: number; obraId: number; situacaoExecucao: string; concluida: boolean }>;
}

// A raiz permanece pendente durante todas as tentativas. UNION também protege
// a leitura de ciclos legados. Nenhum snapshot da escalação original é alterado.
const descendentes = `WITH RECURSIVE tentativas(id) AS (
  SELECT id FROM obras_formacao WHERE id = ?
  UNION SELECT o.id FROM obras_formacao o JOIN tentativas t ON o.reescala_obra_id = t.id
)`;

export function raizReescala(obraId: number): number {
  const visitadas = new Set<number>();
  let atual = obraId;
  while (!visitadas.has(atual)) {
    visitadas.add(atual);
    const obra = database.prepare("SELECT reescala_obra_id AS origem FROM obras_formacao WHERE id=?").get(atual) as { origem: number | null } | undefined;
    if (!obra) throw new Error("Origem da reescalação não encontrada.");
    if (obra.origem == null) return atual;
    atual = obra.origem;
  }
  throw new Error("Vínculo de reescalação inconsistente. Revise o histórico.");
}

export function pendenciaAtendida(obraId: number, ignorarFormacaoId = 0): boolean {
  obraId = raizReescala(obraId);
  const gerenciada=database.prepare(`SELECT p.id,f.tipo_execucao AS tipo FROM obras_formacao o
    JOIN obras_planejadas p ON p.id=o.obra_planejada_id JOIN formacoes_equipe f ON f.id=o.formacao_id
    WHERE o.id=? AND p.fluxo_gerenciado=1`).get(obraId);
  if(gerenciada){const fluxo=fluxoDaObra(Number(gerenciada.id),ignorarFormacaoId);
    if(gerenciada.tipo==="ENTREGA" ? fluxo.entregaCompleta : fluxo.situacaoGeral==="OBRA_CONCLUIDA")return true;}
  return Boolean(database.prepare(`${descendentes}
    SELECT 1 FROM tentativas t JOIN obras_formacao o ON o.id=t.id
    JOIN formacoes_equipe f ON f.id=o.formacao_id
    WHERE o.id<>? AND f.id<>? AND f.situacao_execucao='CONCLUIDA'
      AND f.status_aprovacao IN ('LIBERADA','APROVADA') AND (o.resultado_etapa='COMPLETA' OR (o.resultado_etapa IS NULL AND o.concluida=1)) LIMIT 1`)
    .get(obraId, obraId, ignorarFormacaoId));
}

export function listarTentativasReescala(obraId: number): ObraNaoConcluida["tentativas"] {
  return (database.prepare(`${descendentes}
    SELECT f.id AS formacaoId, o.id AS obraId, f.situacao_execucao AS situacaoExecucao, o.concluida
    FROM tentativas t JOIN obras_formacao o ON o.id=t.id JOIN formacoes_equipe f ON f.id=o.formacao_id
    WHERE o.id<>? ORDER BY f.id DESC`).all(obraId, obraId) as unknown as ObraNaoConcluida["tentativas"])
    .map(t => ({ ...t, concluida: Boolean(t.concluida) }));
}

export function listarObrasNaoConcluidas(busca = ""): ObraNaoConcluida[] {
  // A pendência é derivada da origem, sem linhas ativas duplicáveis. Registre
  // vínculos inválidos antes de excluí-los da lista de ações do Planejamento.
  database.prepare(`INSERT OR IGNORE INTO arquivos_pendencias_obras(obra_origem_id,motivo,dados_json)
    SELECT o.id, 'ORIGEM_OU_PLANEJAMENTO_INDISPONIVEL', json_object('obraId',o.id,'formacaoId',o.formacao_id,
      'planejamentoId',o.obra_planejada_id,'reescalaObraId',o.reescala_obra_id,'resultado',o.resultado_etapa)
    FROM obras_formacao o LEFT JOIN formacoes_equipe f ON f.id=o.formacao_id
    LEFT JOIN obras_planejadas p ON p.id=o.obra_planejada_id
    WHERE o.concluida=0 AND (f.id IS NULL
      OR (o.obra_planejada_id IS NOT NULL AND (p.id IS NULL OR p.situacao='CANCELADA'))
      OR (o.reescala_obra_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM obras_formacao origem WHERE origem.id=o.reescala_obra_id)))`).run();
  const obras = database.prepare(`SELECT o.id AS obraId, f.id AS formacaoId, f.tipo_execucao AS tipoExecucao, o.resultado_etapa AS resultadoEtapa,
    o.nome, o.servico, o.servicos_json AS servicosJson, o.contratante,
    o.localizacao_nome AS localizacaoNome, o.localizacao_url AS localizacaoUrl,
    o.observacoes, o.data_inicio AS dataInicio, o.data_fim_prevista AS dataFimPrevista,
    o.obra_planejada_id AS obraPlanejadaId,
    (SELECT h.descricao FROM historico_formacoes_equipe h WHERE h.formacao_id=f.id
      AND h.tipo IN ('RETIFICACAO_RESULTADO','CONCLUSAO') ORDER BY h.id DESC LIMIT 1) AS historicoResumo,
    COALESCE((SELECT h.criado_em FROM historico_formacoes_equipe h
      WHERE h.formacao_id=f.id AND h.tipo='CONCLUSAO' ORDER BY h.id DESC LIMIT 1), f.atualizado_em) AS encerradaEm
    FROM obras_formacao o JOIN formacoes_equipe f ON f.id=o.formacao_id
    WHERE f.situacao_execucao='CONCLUIDA' AND f.status_aprovacao IN ('LIBERADA','APROVADA')
      AND (o.resultado_etapa IN ('PARCIAL','NAO_REALIZADA') OR (o.resultado_etapa IS NULL AND o.concluida=0))
      AND o.reescala_obra_id IS NULL AND o.equipe_extra=0
      AND (o.obra_planejada_id IS NULL OR EXISTS(SELECT 1 FROM obras_planejadas p WHERE p.id=o.obra_planejada_id AND p.situacao<>'CANCELADA'))
    ORDER BY encerradaEm DESC, f.id DESC, o.ordem`)
    .all() as unknown as (Omit<ObraNaoConcluida, "servicos" | "tentativas"> & { servicosJson: string | null })[];
  const normalizar = (valor: string) => valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  const termo = normalizar(busca.trim());
  return obras.filter(o => !pendenciaAtendida(o.obraId)
    && normalizar(`${o.nome || ""} ${o.servico} ${o.contratante} ${o.localizacaoNome || ""} ${o.localizacaoUrl || ""} ${o.observacoes || ""} #${o.formacaoId}`).includes(termo))
    .map(({ servicosJson, ...obra }) => ({ ...obra, servicos: servicosJson ? JSON.parse(servicosJson) : undefined,
      tentativas: listarTentativasReescala(obra.obraId),
    }));
}

export function validarPendenciaReescala(obraId: number, formacaoId: number, planejamentoId: number | null): void {
  const raiz = raizReescala(obraId);
  const pendencia = listarObrasNaoConcluidas().find(o => o.obraId === raiz);
  if (!pendencia || pendencia.formacaoId === formacaoId || pendencia.obraPlanejadaId !== planejamentoId) {
    throw new Error("Pendência de reescalação inválida ou já atendida. Recarregue o planejamento.");
  }
}
