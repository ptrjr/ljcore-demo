import type { FormacaoEquipe } from "../database/formacao.repository.js";
import { formacaoNoPeriodo } from "./periodo-formacao.service.js";

export function dataCalendarioValida(data: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;
  const instante = new Date(`${data}T12:00:00Z`);
  return !Number.isNaN(instante.getTime()) && instante.toISOString().slice(0, 10) === data;
}

export function motivoDataJornada(formacao: Pick<FormacaoEquipe,"dataInicio"|"dataFimPrevista"|"dataFim"|"obras">,data:string): string|null {
  if (!formacaoNoPeriodo(formacao,data,data))return "Fora das datas das obras ou após o encerramento da escalação.";
  if([0,6].includes(new Date(`${data}T12:00:00Z`).getUTCDay()))return "Fim de semana: movimentação do veículo não comprova trabalho da equipe.";
  return null;
}

export function planejarAnalisePeriodo(
  formacao: Pick<FormacaoEquipe, "dataInicio" | "dataFimPrevista" | "dataFim" | "obras" | "situacaoExecucao" | "statusAprovacao"> & {veiculoTerceirizado?: boolean; rastreamento?: FormacaoEquipe["rastreamento"]},
  inicio: string,
  fim: string,
  hoje: string
): Array<{ data: string; motivo: string | null }> {
  if (![inicio, fim, hoje].every(dataCalendarioValida)) {
    throw new Error("Informe datas válidas no formato AAAA-MM-DD.");
  }
  if (inicio > fim) throw new Error("A data inicial não pode ser posterior à data final.");
  if (formacao.veiculoTerceirizado) throw new Error("Veículo terceirizado: esta escalação não utiliza análise Khronos.");
  if (formacao.rastreamento && !formacao.rastreamento.aplicavel) throw new Error(formacao.rastreamento.motivo);
  const primeiro = new Date(`${inicio}T12:00:00Z`);
  const ultimo = new Date(`${fim}T12:00:00Z`);
  if ((ultimo.getTime() - primeiro.getTime()) / 86400000 + 1 > 62) {
    throw new Error("O período pode ter no máximo 62 dias.");
  }
  if (formacao.situacaoExecucao === "CANCELADA" ||
      !["LIBERADA", "APROVADA"].includes(formacao.statusAprovacao)) {
    throw new Error("Selecione uma escalação salva e não cancelada para analisar.");
  }
  const datas: Array<{ data: string; motivo: string | null }> = [];
  for (const dia = primeiro; dia <= ultimo; dia.setUTCDate(dia.getUTCDate() + 1)) {
    const data = dia.toISOString().slice(0, 10);
    let motivo: string | null = null;
    if (data >= hoje) {
      motivo = "O dia ainda não terminou.";
    } else motivo=motivoDataJornada(formacao,data);
    datas.push({ data, motivo });
  }
  return datas;
}
