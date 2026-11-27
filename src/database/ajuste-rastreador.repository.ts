import { validarHorariosJornada } from "../services/validacao-jornada.service.js";
import { database } from "./database.js";
import { validarDataJornadaNaFormacao } from "./rastreador.repository.js";

export interface DadosAjusteRastreador {
  jornadaRastreadorId: number;
  funcionarioId: number;
  entrada1?: string | null;
  saida1?: string | null;
  entrada2?: string | null;
  saida2?: string | null;
  observacao?: string | null;
  conferido?: boolean;
}

export interface AjusteRastreador {
  id: number;
  jornadaRastreadorId: number;
  funcionarioId: number;
  funcionarioNome: string;
  entrada1: string | null;
  saida1: string | null;
  entrada2: string | null;
  saida2: string | null;
  observacao: string | null;
  conferido: number;
}

function horarioValido(
  horario: string | null | undefined
): boolean {
  if (!horario) {
    return true;
  }

  return /^([01]\d|2[0-3]):[0-5]\d$/.test(
    horario
  );
}

export function salvarAjusteRastreador(
  dados: DadosAjusteRastreador
): AjusteRastreador {
  validarHorariosJornada(dados,dados.conferido!==false);

  const pertenceAFormacao = database
    .prepare(`
      SELECT integrante.id, jornada.formacao_id AS formacaoId, jornada.data
      FROM integrantes_formacao integrante

      INNER JOIN jornadas_rastreador jornada
        ON jornada.formacao_id =
          integrante.formacao_id

      WHERE jornada.id = ?
        AND integrante.funcionario_id = ?
    `)
    .get(
      dados.jornadaRastreadorId,
      dados.funcionarioId
    ) as { id: number; formacaoId: number; data: string } | undefined;

  if (!pertenceAFormacao) {
    throw new Error(
      "O funcionário não pertence à formação desta jornada."
    );
  }

  validarDataJornadaNaFormacao(pertenceAFormacao.formacaoId, pertenceAFormacao.data);

  database
    .prepare(`
      INSERT INTO ajustes_rastreador_funcionario (
        jornada_rastreador_id,
        funcionario_id,
        entrada_1,
        saida_1,
        entrada_2,
        saida_2,
        observacao,
        conferido
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)

      ON CONFLICT (
        jornada_rastreador_id,
        funcionario_id
      ) DO UPDATE SET
        entrada_1 = excluded.entrada_1,
        saida_1 = excluded.saida_1,
        entrada_2 = excluded.entrada_2,
        saida_2 = excluded.saida_2,
        observacao = excluded.observacao,
        conferido = excluded.conferido,
        atualizado_em = CURRENT_TIMESTAMP
    `)
    .run(
      dados.jornadaRastreadorId,
      dados.funcionarioId,
      dados.entrada1 || null,
      dados.saida1 || null,
      dados.entrada2 || null,
      dados.saida2 || null,
      dados.observacao?.trim() || null,
      dados.conferido === false ? 0 : 1
    );

  return buscarAjusteRastreador(
    dados.jornadaRastreadorId,
    dados.funcionarioId
  )!;
}

export function buscarAjusteRastreador(
  jornadaRastreadorId: number,
  funcionarioId: number
): AjusteRastreador | undefined {
  return database
    .prepare(`
      SELECT
        ajuste.id,
        ajuste.jornada_rastreador_id
          AS jornadaRastreadorId,
        ajuste.funcionario_id
          AS funcionarioId,
        funcionario.nome
          AS funcionarioNome,
        ajuste.entrada_1 AS entrada1,
        ajuste.saida_1 AS saida1,
        ajuste.entrada_2 AS entrada2,
        ajuste.saida_2 AS saida2,
        ajuste.observacao,
        ajuste.conferido
      FROM ajustes_rastreador_funcionario ajuste

      INNER JOIN funcionarios funcionario
        ON funcionario.id =
          ajuste.funcionario_id

      WHERE ajuste.jornada_rastreador_id = ?
        AND ajuste.funcionario_id = ?
    `)
    .get(
      jornadaRastreadorId,
      funcionarioId
    ) as AjusteRastreador | undefined;
}

export function listarAjustesDaJornada(
  jornadaRastreadorId: number
): AjusteRastreador[] {
  return database
    .prepare(`
      SELECT
        ajuste.id,
        ajuste.jornada_rastreador_id
          AS jornadaRastreadorId,
        ajuste.funcionario_id
          AS funcionarioId,
        funcionario.nome
          AS funcionarioNome,
        ajuste.entrada_1 AS entrada1,
        ajuste.saida_1 AS saida1,
        ajuste.entrada_2 AS entrada2,
        ajuste.saida_2 AS saida2,
        ajuste.observacao,
        ajuste.conferido
      FROM ajustes_rastreador_funcionario ajuste

      INNER JOIN funcionarios funcionario
        ON funcionario.id =
          ajuste.funcionario_id

      WHERE ajuste.jornada_rastreador_id = ?
      ORDER BY funcionario.nome
    `)
    .all(
      jornadaRastreadorId
    ) as unknown as AjusteRastreador[];
}

export function excluirAjusteRastreador(
  jornadaRastreadorId: number,
  funcionarioId: number
): boolean {
  const resultado = database
    .prepare(`
      DELETE FROM ajustes_rastreador_funcionario
      WHERE jornada_rastreador_id = ?
        AND funcionario_id = ?
    `)
    .run(
      jornadaRastreadorId,
      funcionarioId
    );

  return resultado.changes > 0;
}
