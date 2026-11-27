import type { DatabaseSync } from "node:sqlite";
import { inicioCompetenciaSQL, fimCompetenciaSQL } from "../services/periodo-competencia.service.js";

// A proteção faz parte da mesma instrução/transação da gravação. Inclui o corte
// oficial e o período documental do snapshot antigo, que nunca é regravado.
export function instalarProtecaoFechamentos(db: DatabaseSync) {
  const entre = (data: string) => `((${data} BETWEEN ${inicioCompetenciaSQL} AND ${fimCompetenciaSQL}) OR
    (${data} BETWEEN json_extract(fm.dados_json,'$.competencia.inicio') AND json_extract(fm.dados_json,'$.competencia.fim')))`;
  const bloqueio = (pessoa: string, condicao: string) => `SELECT RAISE(ABORT, 'Competência ' || printf('%02d/%04d',fm.mes,fm.ano) || ' fechada. Alteração bloqueada; não há retificação automática.')
    FROM fechamentos_mensais fm WHERE fm.funcionario_id=${pessoa} AND (${condicao}) LIMIT 1;`;
  const sobrepoe=(inicio:string,fim:string)=>`((${inicioCompetenciaSQL}<=${fim} AND ${fimCompetenciaSQL}>=${inicio}) OR
    (json_extract(fm.dados_json,'$.competencia.inicio')<=${fim} AND json_extract(fm.dados_json,'$.competencia.fim')>=${inicio}))`;
  const instalar = (tabela: string, evento: string, teste: string, sufixo = "") => {
    const nome = `proteger_fechamento_${tabela}_${evento.toLowerCase()}${sufixo}`;
    db.exec(`CREATE TRIGGER IF NOT EXISTS ${nome} BEFORE ${evento} ON ${tabela} BEGIN ${teste} END`);
  };
  for (const evento of ["INSERT", "UPDATE", "DELETE"]) {
    const refs = evento === "UPDATE" ? ["OLD", "NEW"] : [evento === "DELETE" ? "OLD" : "NEW"];
    for (const tabela of ["marcacoes_secullum", "decisoes_evidencias_contrato"]) {
      instalar(tabela, evento, refs.map(r => bloqueio(`${r}.funcionario_id`, entre(`${r}.data`))).join("\n"));
    }
    instalar("cartoes_importados", evento, refs.map(r => bloqueio(`${r}.funcionario_id`, sobrepoe(`${r}.periodo_inicio`,`${r}.periodo_fim`))).join("\n"));
    instalar("jornadas_rastreador", evento, refs.map(r => `SELECT RAISE(ABORT, 'Competência ' || printf('%02d/%04d',fm.mes,fm.ano) || ' fechada. Jornada protegida.')
      FROM fechamentos_mensais fm WHERE ${entre(`${r}.data`)} AND
      (fm.funcionario_id=(SELECT lider_id FROM formacoes_equipe WHERE id=${r}.formacao_id) OR
      EXISTS(SELECT 1 FROM integrantes_formacao i WHERE i.formacao_id=${r}.formacao_id AND i.funcionario_id=fm.funcionario_id)) LIMIT 1;`).join("\n"));
    instalar("ajustes_rastreador_funcionario", evento, refs.map(r => bloqueio(`${r}.funcionario_id`, `EXISTS(SELECT 1 FROM jornadas_rastreador j WHERE j.id=${r}.jornada_rastreador_id AND ${entre("j.data")})`)).join("\n"));
  }
  // Nos limites dos intervalos detectamos qualquer mudança de cobertura, sem
  // impedir desligamento/recontratação futura que preserve os meses anteriores.
  const cobertura = (r:string) => `(d.data BETWEEN COALESCE(${r}.admissao,'0001-01-01') AND COALESCE(${r}.desligamento,'9999-12-31'))`;
  const diferenca = `EXISTS(SELECT 1 FROM (SELECT ${inicioCompetenciaSQL} AS data UNION SELECT json_extract(fm.dados_json,'$.competencia.inicio') UNION SELECT OLD.admissao
    UNION SELECT date(OLD.desligamento,'+1 day') UNION SELECT NEW.admissao UNION SELECT date(NEW.desligamento,'+1 day')) d
    WHERE ${entre("d.data")} AND ${cobertura("OLD")}<>${cobertura("NEW")})`;
  instalar("funcionarios", "UPDATE", bloqueio("OLD.id", `${diferenca}
    AND NOT (NEW.admissao>COALESCE(OLD.desligamento,'9999-12-31') AND EXISTS(SELECT 1 FROM contratos_funcionario c WHERE c.funcionario_id=OLD.id AND c.admissao IS OLD.admissao AND c.desligamento IS OLD.desligamento) AND NEW.admissao>${fimCompetenciaSQL})`));
  instalar("funcionarios", "DELETE", bloqueio("OLD.id", "1=1"));
  instalar("contratos_funcionario", "UPDATE", bloqueio("OLD.funcionario_id", diferenca));
  instalar("contratos_funcionario", "DELETE", bloqueio("OLD.funcionario_id", sobrepoe("COALESCE(OLD.admissao,'0001-01-01')","COALESCE(OLD.desligamento,'9999-12-31')")));
  instalar("contratos_funcionario", "INSERT", bloqueio("NEW.funcionario_id", sobrepoe("COALESCE(NEW.admissao,'0001-01-01')","COALESCE(NEW.desligamento,'9999-12-31')")));
  for (const evento of ["INSERT","UPDATE","DELETE"]) {
    const r=evento==="DELETE"?"OLD":"NEW";
    instalar("integrantes_formacao",evento,bloqueio(`${r}.funcionario_id`,`EXISTS(SELECT 1 FROM jornadas_rastreador j WHERE j.formacao_id=${r}.formacao_id AND ${entre("j.data")})`));
    instalar("configuracoes_funcionario",evento,bloqueio(`${r}.funcionario_id`,evento==="UPDATE"?"OLD.usa_rastreador<>NEW.usa_rastreador":"1=1"));
  }
  for (const evento of ["UPDATE","DELETE"]) instalar("formacoes_equipe",evento,`SELECT RAISE(ABORT,'Competência fechada. Preserve a escalação e suas jornadas.') FROM fechamentos_mensais fm
    WHERE EXISTS(SELECT 1 FROM jornadas_rastreador j WHERE j.formacao_id=OLD.id AND ${entre("j.data")})
    AND (fm.funcionario_id=OLD.lider_id OR EXISTS(SELECT 1 FROM integrantes_formacao i WHERE i.formacao_id=OLD.id AND i.funcionario_id=fm.funcionario_id))
    ${evento==="UPDATE"?"AND (OLD.lider_id IS NOT NEW.lider_id OR OLD.data_inicio IS NOT NEW.data_inicio OR OLD.data_fim IS NOT NEW.data_fim OR OLD.situacao_execucao IS NOT NEW.situacao_execucao OR OLD.status_aprovacao IS NOT NEW.status_aprovacao)":""} LIMIT 1;`);
}
