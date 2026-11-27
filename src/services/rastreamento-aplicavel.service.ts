export function aplicabilidadeRastreamento(formacao: { veiculoId?: number | null; veiculoTerceirizado?: boolean;
  liderId?: number | null; integrantes?: unknown[]; situacaoExecucao?: string; statusAprovacao?: string }) {
  if (formacao.situacaoExecucao === "CANCELADA") return { aplicavel: false, motivo: "Rastreamento não aplicável — escalação cancelada." };
  if (formacao.statusAprovacao && !["LIBERADA","APROVADA"].includes(formacao.statusAprovacao)) return { aplicavel: false, motivo: "Rastreamento não aplicável — salve a escalação antes de analisar." };
  if (formacao.veiculoTerceirizado) return { aplicavel: false, motivo: "Rastreamento não aplicável — Veículo terceirizado." };
  if (!formacao.veiculoId) return { aplicavel: false, motivo: "Rastreamento não aplicável — sem veículo registrado." };
  if (!formacao.liderId && !formacao.integrantes?.length) return { aplicavel: false, motivo: "Rastreamento não aplicável — equipe totalmente terceirizada ou sem integrantes próprios." };
  return { aplicavel: true, motivo: "Rastreamento aplicável aos integrantes próprios; requer vínculo Khronos do veículo." };
}
