import { database } from "./database.js";

export type TipoSincronizacaoKhronos =
  | "MANUAL"
  | "AUTOMATICA";

export type StatusSincronizacaoKhronos =
  | "INICIADA"
  | "SUCESSO"
  | "PARCIAL"
  | "ERRO";

export interface ResultadoSincronizacaoKhronos {
  quantidadePendentes?: number;
  quantidadeUnidades: number;
  quantidadeSucessos: number;
  quantidadeErros: number;
  quantidadePaginas: number;
  quantidadeEventos: number;
  quantidadeInserida: number;
  quantidadeAtualizada: number;
  quantidadeIgnorada: number;
}

export interface SincronizacaoKhronosListada {
  id: number;
  dataReferencia: string;
  tipo: TipoSincronizacaoKhronos;
  status: StatusSincronizacaoKhronos;
  quantidadeUnidades: number;
  quantidadeSucessos: number;
  quantidadeErros: number;
  quantidadePaginas: number;
  quantidadeEventos: number;
  quantidadeInserida: number;
  quantidadeAtualizada: number;
  quantidadeIgnorada: number;
  erroGeral: string | null;
  iniciadoEm: string;
  finalizadoEm: string | null;
}

export function iniciarSincronizacaoKhronos(
  dataReferencia: string,
  tipo: TipoSincronizacaoKhronos
): number {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(
      dataReferencia
    )
  ) {
    throw new Error(
      "A data de referência da sincronização é inválida."
    );
  }

  const resultado = database
    .prepare(`
      INSERT INTO sincronizacoes_khronos (
        data_referencia,
        tipo,
        status
      )
      VALUES (?, ?, 'INICIADA')
    `)
    .run(
      dataReferencia,
      tipo
    );

  return Number(
    resultado.lastInsertRowid
  );
}

export function finalizarSincronizacaoKhronos(
  sincronizacaoId: number,
  resultado: ResultadoSincronizacaoKhronos,
  dadosCompletos: unknown
): void {
  const status:
    StatusSincronizacaoKhronos =
      resultado.quantidadeErros > 0 || (resultado.quantidadePendentes ?? 0) > 0
        ? "PARCIAL"
        : "SUCESSO";

  database
    .prepare(`
      UPDATE sincronizacoes_khronos
      SET
        status = ?,
        quantidade_unidades = ?,
        quantidade_sucessos = ?,
        quantidade_erros = ?,
        quantidade_paginas = ?,
        quantidade_eventos = ?,
        quantidade_inserida = ?,
        quantidade_atualizada = ?,
        quantidade_ignorada = ?,
        erro_geral = NULL,
        dados_json = ?,
        finalizado_em = CURRENT_TIMESTAMP
      WHERE id = ?
    `)
    .run(
      status,
      resultado.quantidadeUnidades,
      resultado.quantidadeSucessos,
      resultado.quantidadeErros,
      resultado.quantidadePaginas,
      resultado.quantidadeEventos,
      resultado.quantidadeInserida,
      resultado.quantidadeAtualizada,
      resultado.quantidadeIgnorada,
      JSON.stringify(dadosCompletos),
      sincronizacaoId
    );
}

export function registrarErroSincronizacaoKhronos(
  sincronizacaoId: number,
  erro: string
): void {
  database
    .prepare(`
      UPDATE sincronizacoes_khronos
      SET
        status = 'ERRO',
        erro_geral = ?,
        finalizado_em = CURRENT_TIMESTAMP
      WHERE id = ?
    `)
    .run(
      erro,
      sincronizacaoId
    );
}

export function listarSincronizacoesKhronos(
  limite = 30
): SincronizacaoKhronosListada[] {
  const limiteSeguro =
    Number.isInteger(limite)
      ? Math.min(
          Math.max(limite, 1),
          200
        )
      : 30;

  return database
    .prepare(`
      SELECT
        id,

        data_referencia
          AS dataReferencia,

        tipo,
        status,

        quantidade_unidades
          AS quantidadeUnidades,

        quantidade_sucessos
          AS quantidadeSucessos,

        quantidade_erros
          AS quantidadeErros,

        quantidade_paginas
          AS quantidadePaginas,

        quantidade_eventos
          AS quantidadeEventos,

        quantidade_inserida
          AS quantidadeInserida,

        quantidade_atualizada
          AS quantidadeAtualizada,

        quantidade_ignorada
          AS quantidadeIgnorada,

        erro_geral
          AS erroGeral,

        iniciado_em
          AS iniciadoEm,

        finalizado_em
          AS finalizadoEm

      FROM sincronizacoes_khronos

      ORDER BY id DESC
      LIMIT ?
    `)
    .all(
      limiteSeguro
    ) as unknown as
      SincronizacaoKhronosListada[];
}

export function obterConfiguracaoKhronos(
  chave: string
): string | null {
  const configuracao = database
    .prepare(`
      SELECT valor
      FROM configuracoes
      WHERE chave = ?
    `)
    .get(chave) as {
      valor: string;
    } | undefined;

  return configuracao?.valor ?? null;
}

export function salvarConfiguracaoKhronos(
  chave: string,
  valor: string
): void {
  database
    .prepare(`
      INSERT INTO configuracoes (
        chave,
        valor
      )
      VALUES (?, ?)

      ON CONFLICT(chave) DO UPDATE SET
        valor = excluded.valor,
        atualizado_em =
          CURRENT_TIMESTAMP
    `)
    .run(
      chave,
      valor
    );
}
