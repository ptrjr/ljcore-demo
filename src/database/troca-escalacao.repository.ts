import { database } from "./database.js";

// Fragmentos SQL internos: os argumentos são aliases/expressões constantes do código,
// nunca valores recebidos da API. Datas e IDs externos continuam parametrizados.
export function sqlFimRealNaTroca(anterior: string, inicio: string): string {
  return `(${anterior}.situacao_execucao = 'CONCLUIDA'
    AND ${anterior}.data_fim IS NOT NULL AND ${anterior}.data_fim = ${inicio})`;
}

export function sqlSucessoraNaTroca(anterior: string, data: string, mesmoRecurso: string): string {
  // Se várias tentativas começaram e terminaram no mesmo dia, o ID desempata
  // as encerradas para que elas não excluam umas às outras da consulta diária.
  return `${sqlFimRealNaTroca(anterior, data)} AND EXISTS (
    SELECT 1 FROM formacoes_equipe sucessora
    WHERE sucessora.id <> ${anterior}.id AND sucessora.data_inicio = ${data}
      AND sucessora.status_aprovacao IN ('LIBERADA', 'APROVADA')
      AND sucessora.situacao_execucao <> 'CANCELADA'
      AND (sucessora.situacao_execucao <> 'CONCLUIDA'
        OR sucessora.data_inicio > ${anterior}.data_inicio
        OR (sucessora.data_inicio = ${anterior}.data_inicio AND sucessora.id > ${anterior}.id))
      AND (${mesmoRecurso})
  )`;
}

export function sqlVeiculoTransferido(anterior: string, data: string): string {
  return sqlSucessoraNaTroca(anterior, data, `EXISTS (
    SELECT 1 FROM veiculos_formacao novo_veiculo
    WHERE novo_veiculo.formacao_id = sucessora.id AND novo_veiculo.veiculo_id = ${anterior}.veiculo_id
  )`);
}

export function veiculoTransferidoNaData(formacaoId: number, data: string): boolean {
  return Boolean(database.prepare(`SELECT 1 FROM formacoes_equipe anterior
    WHERE anterior.id = ? AND ${sqlVeiculoTransferido("anterior", "?")}`).get(formacaoId, data, data));
}
