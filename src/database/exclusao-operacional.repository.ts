import { inicioCompetenciaSQL, fimCompetenciaSQL } from "../services/periodo-competencia.service.js";
import { createHash } from "node:crypto";
import { database } from "./database.js";

export interface SelecaoExclusao { escopo: "ISOLADA" | "CADEIA"; obraPlanejadaId?: number; obraIdOrigem?: number }
export function previaExclusaoOperacional(formacaoId: number, selecao: SelecaoExclusao) {
  if (!Number.isSafeInteger(formacaoId) || formacaoId <= 0 || !["ISOLADA","CADEIA"].includes(selecao.escopo)) throw new Error("Seleção de exclusão inválida.");
  const origem = database.prepare("SELECT * FROM obras_formacao WHERE formacao_id=? ORDER BY id").all(formacaoId);
  if (!origem.length) throw new Error("Escalação não encontrada.");
  let obras = origem;
  if (selecao.escopo === "CADEIA") {
    if (selecao.obraPlanejadaId != null) {
      if (!Number.isSafeInteger(selecao.obraPlanejadaId) || !origem.some(o => o.obra_planejada_id === selecao.obraPlanejadaId)) throw new Error("Selecione uma obra vinculada a esta escalação.");
      if (origem.find(o => o.obra_planejada_id === selecao.obraPlanejadaId)?.equipe_extra) throw new Error("Equipe extra é independente da cadeia principal. Use a exclusão isolada.");
      obras = database.prepare("SELECT * FROM obras_formacao WHERE obra_planejada_id=? AND equipe_extra=0 ORDER BY id").all(selecao.obraPlanejadaId);
    } else {
      const obraId = selecao.obraIdOrigem;
      if (!origem.some(o => o.id === obraId)) throw new Error("Escolha a obra original da cadeia a excluir.");
      if (origem.find(o => o.id === obraId)?.equipe_extra) throw new Error("Equipe extra é independente da cadeia principal. Use a exclusão isolada.");
      obras = database.prepare(`WITH RECURSIVE raiz(id) AS (
        SELECT ? UNION SELECT o.reescala_obra_id FROM obras_formacao o JOIN raiz r ON o.id=r.id WHERE o.reescala_obra_id IS NOT NULL
      ), cadeia(id) AS (SELECT id FROM raiz UNION SELECT o.id FROM obras_formacao o JOIN cadeia c ON o.reescala_obra_id=c.id OR o.entrega_origem_obra_id=c.id)
      SELECT o.* FROM obras_formacao o JOIN cadeia c ON c.id=o.id WHERE o.equipe_extra=0 ORDER BY o.id`).all(Number(obraId));
    }
  }
  const ids = new Set(obras.map(o => Number(o.id))), formacoesIds = [...new Set(obras.map(o => Number(o.formacao_id)))];
  const bloqueios: string[] = [];
  const referencias = database.prepare("SELECT id,reescala_obra_id,entrega_origem_obra_id FROM obras_formacao ORDER BY id").all();
  if (referencias.some(o => !ids.has(Number(o.id)) && (ids.has(Number(o.reescala_obra_id)) || ids.has(Number(o.entrega_origem_obra_id))))) {
    bloqueios.push("Existem etapas/reescalações dependentes fora da seleção. Selecione a cadeia completa ou use cancelamento.");
  }
  const snapshots: unknown[] = [];
  const formacoes = formacoesIds.map(id => {
    const formacao = database.prepare("SELECT * FROM formacoes_equipe WHERE id=?").get(id)!;
    const todas = database.prepare("SELECT id,nome,servico,contratante FROM obras_formacao WHERE formacao_id=? ORDER BY ordem").all(id);
    const removidas = todas.filter(o => ids.has(Number(o.id))), preservadas = todas.filter(o => !ids.has(Number(o.id)));
    const vinculos = ["integrantes_formacao","terceirizados_formacao","veiculos_formacao","historico_formacoes_equipe"].map(tabela => database.prepare(`SELECT * FROM ${tabela} WHERE formacao_id=? ORDER BY 1,2`).all(id));
    for (const tabela of ["jornadas_rastreador","sugestoes_jornada_rastreador","contextos_rastreador"]) {
      if (database.prepare(`SELECT 1 FROM ${tabela} WHERE formacao_id=? LIMIT 1`).get(id)) bloqueios.push(`Escalação #${id} possui jornadas, análises ou contexto do Rastreador. Preserve esses dados e use cancelamento.`);
    }
    const fechado = database.prepare(`SELECT 1 FROM fechamentos_mensais fm
      WHERE (fm.funcionario_id=? OR EXISTS (SELECT 1 FROM integrantes_formacao i WHERE i.formacao_id=? AND i.funcionario_id=fm.funcionario_id))
      AND ${inicioCompetenciaSQL}<=COALESCE(?,?, '9999-12-31')
      AND ${fimCompetenciaSQL}>=? LIMIT 1`)
      .get(formacao.lider_id ?? null, id, formacao.data_fim ?? null, formacao.data_fim_prevista ?? null, formacao.data_inicio!);
    if (fechado) bloqueios.push(`Escalação #${id} participa de período com fechamento de funcionário. Use cancelamento para preservar o histórico consolidado.`);
    snapshots.push({ formacao, todas, vinculos });
    return { id, tipoExecucao: String(formacao.tipo_execucao), remocaoTotal: !preservadas.length, removidas, preservadas };
  });
  const revisao = createHash("sha256").update(JSON.stringify({ selecao, obras, snapshots, bloqueios })).digest("hex");
  return { escopo: selecao.escopo, formacoes, snapshots, obras, bloqueios: [...new Set(bloqueios)], revisao,
    aviso: "Os registros selecionados serão retirados da operação, preservados em arquivo de auditoria com seus resultados, vínculos e históricos. Excluir a reescalação não altera o resultado da obra original; use Retificar resultado caso o resultado original esteja incorreto. Cadastros de pessoas, veículos e obras planejadas serão preservados.",
    obrasIds: [...ids] };
}

export function excluirOperacional(formacaoId: number, dados: SelecaoExclusao & { confirmar?: unknown; palavra?: unknown; revisao?: unknown }) {
  if (dados.confirmar !== true || dados.palavra !== "EXCLUIR") throw new Error("Confirme todos os efeitos e digite exatamente EXCLUIR.");
  database.exec("BEGIN IMMEDIATE");
  try {
    const previa = previaExclusaoOperacional(formacaoId, { escopo: dados.escopo,
      ...(dados.obraPlanejadaId != null ? { obraPlanejadaId: dados.obraPlanejadaId } : {}),
      ...(dados.obraIdOrigem != null ? { obraIdOrigem: dados.obraIdOrigem } : {}) });
    if (dados.revisao !== previa.revisao) throw new Error("A seleção mudou. Reabra a prévia antes de excluir.");
    if (previa.bloqueios.length) throw new Error(previa.bloqueios.join(" "));
    const planos = new Set<number>();
    for (const id of previa.obrasIds) {
      const obra = database.prepare("SELECT obra_planejada_id FROM obras_formacao WHERE id=?").get(id)!;
      if (obra.obra_planejada_id) planos.add(Number(obra.obra_planejada_id));
      database.prepare("UPDATE obras_formacao SET reescala_obra_id=NULL,entrega_origem_obra_id=NULL WHERE id=?").run(id);
    }
    for (const id of previa.obrasIds) database.prepare("DELETE FROM obras_formacao WHERE id=?").run(id);
    for (const f of previa.formacoes) {
      if (f.remocaoTotal) database.prepare("DELETE FROM formacoes_equipe WHERE id=?").run(f.id);
      else {
        const primeira = database.prepare("SELECT * FROM obras_formacao WHERE formacao_id=? ORDER BY ordem LIMIT 1").get(f.id)!;
        database.prepare(`UPDATE formacoes_equipe SET servico=?,contratante=?,localizacao_nome=?,localizacao_url=?,
          data_inicio=(SELECT MIN(data_inicio) FROM obras_formacao WHERE formacao_id=?),
          data_fim_prevista=(SELECT MAX(data_fim_prevista) FROM obras_formacao WHERE formacao_id=?), atualizado_em=CURRENT_TIMESTAMP WHERE id=?`)
          .run(primeira.servico!,primeira.contratante!,primeira.localizacao_nome ?? null,primeira.localizacao_url ?? null,f.id,f.id,f.id);
        database.prepare(`INSERT INTO historico_formacoes_equipe(formacao_id,tipo,descricao,dados_novos_json,usuario_nome)
          VALUES (?,'EXCLUSAO_PARCIAL','Etapas da cadeia excluídas; demais obras e recursos preservados.',?,'Operação local')`).run(f.id,JSON.stringify(f));
      }
    }
    for (const id of planos) {
      database.prepare("UPDATE obras_planejadas SET versao=versao+1,atualizado_em=CURRENT_TIMESTAMP WHERE id=?").run(id);
      database.prepare(`INSERT INTO historico_obras_planejadas(obra_planejada_id,tipo,descricao,dados_novos_json)
        VALUES (?,'EXCLUSAO_ETAPAS','Etapas excluídas mediante confirmação explícita; cadastro original preservado.',?)`).run(id,JSON.stringify(previa));
    }
    database.prepare("INSERT INTO exclusoes_operacionais(escopo,dados_json,responsavel) VALUES (?,?,'Operação local')").run(dados.escopo,JSON.stringify(previa));
    if (database.prepare("PRAGMA foreign_key_check").all().length) throw new Error("Exclusão bloqueada por referências inconsistentes.");
    database.exec("COMMIT");
    return previa;
  } catch (error) {
    database.exec("ROLLBACK");
    if (error instanceof Error && /FOREIGN KEY/i.test(error.message)) throw new Error("Exclusão bloqueada por dependência vinculada. Nenhuma alteração foi gravada; use cancelamento.");
    throw error;
  }
}
