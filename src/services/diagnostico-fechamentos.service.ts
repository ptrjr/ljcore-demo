import { database } from "../database/database.js";
import { periodoCompetencia } from "./periodo-competencia.service.js";

export function diagnosticarFechamentosCorte() {
  const fechamentos = database.prepare("SELECT id,funcionario_id AS funcionarioId,ano,mes,dados_json AS dadosJson FROM fechamentos_mensais ORDER BY ano,mes,id").all();
  return fechamentos.flatMap(f => {
    const oficial = periodoCompetencia(Number(f.ano),Number(f.mes));
    let snapshot: {competencia?:{inicio?:string;fim?:string}};
    try {snapshot=JSON.parse(String(f.dadosJson));} catch {snapshot={};}
    const antigo=snapshot.competencia;
    if (antigo?.inicio===oficial.periodoInicio && antigo?.fim===oficial.periodoFim) return [];
    return [{id:f.id,funcionarioId:f.funcionarioId,ano:f.ano,mes:f.mes,
      periodoDocumentado:antigo ?? null,periodoOficial:oficial,
      acao:"Conferir cartões, dias 24/25, faltas, banco de horas e decisões do RH com os documentos originais. Nenhum valor foi recalculado ou alterado."}];
  });
}
