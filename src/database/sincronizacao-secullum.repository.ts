import { database } from "./database.js";

export type TipoSincronizacaoSecullum =
  | "INDIVIDUAL"
  | "LOTE"
  | "AUTOMATICA";

export type StatusSincronizacaoSecullum =
  | "INICIADA"
  | "SUCESSO"
  | "PARCIAL"
  | "ERRO";

export type StatusItemSincronizacao =
  | "SINCRONIZADO"
  | "IGNORADO"
  | "ERRO";

export interface ItemSincronizacaoSecullum {
  funcionarioId: number | null;
  funcionarioNome: string;
  numeroFolha: string | null;
  status: StatusItemSincronizacao;
  marcacoesSincronizadas?: number;
  motivo?: string | null;
}

export interface SincronizacaoSecullumListada {
  quantidadeIgnoradosDesligamento: number;
  quantidadePendencias: number;
  id: number;
  tipo: TipoSincronizacaoSecullum;
  ano: number;
  mes: number;
  status: StatusSincronizacaoSecullum;
  quantidadeAtivos: number;
  quantidadeSincronizados: number;
  quantidadeIgnorados: number;
  quantidadeErros: number;
  erroGeral: string | null;
  iniciadoEm: string;
  finalizadoEm: string | null;
}

export function iniciarSincronizacaoSecullum(
  tipo: TipoSincronizacaoSecullum,
  ano: number,
  mes: number
): number {
  const resultado = database
    .prepare(`
      INSERT INTO sincronizacoes_secullum (
        tipo,
        ano,
        mes,
        status
      )
      VALUES (?, ?, ?, 'INICIADA')
    `)
    .run(
      tipo,
      ano,
      mes
    );

  return Number(
    resultado.lastInsertRowid
  );
}

export function salvarItemSincronizacaoSecullum(
  sincronizacaoId: number,
  item: ItemSincronizacaoSecullum
): void {
  database
    .prepare(`
      INSERT INTO itens_sincronizacao_secullum (
        sincronizacao_id,
        funcionario_id,
        funcionario_nome,
        numero_folha,
        status,
        marcacoes_sincronizadas,
        motivo
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      sincronizacaoId,
      item.funcionarioId,
      item.funcionarioNome,
      item.numeroFolha,
      item.status,
      item.marcacoesSincronizadas ?? 0,
      item.motivo ?? null
    );
}

export function finalizarSincronizacaoSecullum(
  sincronizacaoId: number,
  dados: {
    status:
      StatusSincronizacaoSecullum;
    quantidadeAtivos: number;
    quantidadeSincronizados: number;
    quantidadeIgnorados: number;
    quantidadeErros: number;
    erroGeral?: string | null;
  }
): void {
  database
    .prepare(`
      UPDATE sincronizacoes_secullum
      SET
        status = ?,
        quantidade_ativos = ?,
        quantidade_sincronizados = ?,
        quantidade_ignorados = ?,
        quantidade_erros = ?,
        erro_geral = ?,
        finalizado_em =
          CURRENT_TIMESTAMP
      WHERE id = ?
    `)
    .run(
      dados.status,
      dados.quantidadeAtivos,
      dados.quantidadeSincronizados,
      dados.quantidadeIgnorados,
      dados.quantidadeErros,
      dados.erroGeral ?? null,
      sincronizacaoId
    );
}

export function listarSincronizacoesSecullum(
  limite = 20
): SincronizacaoSecullumListada[] {
  const limiteSeguro =
    Number.isInteger(limite)
      ? Math.min(
          Math.max(limite, 1),
          100
        )
      : 20;

  return database
    .prepare(`
      SELECT
        id,
        (SELECT COUNT(*) FROM itens_sincronizacao_secullum item
          WHERE item.sincronizacao_id=sincronizacoes_secullum.id AND item.motivo LIKE 'REVISAR:%') AS quantidadePendencias,
        (SELECT COUNT(*) FROM itens_sincronizacao_secullum item
          WHERE item.sincronizacao_id=sincronizacoes_secullum.id AND item.status='IGNORADO' AND item.motivo LIKE 'Funcionário desligado em %') AS quantidadeIgnoradosDesligamento,
        tipo,
        ano,
        mes,
        status,

        quantidade_ativos
          AS quantidadeAtivos,

        quantidade_sincronizados
          AS quantidadeSincronizados,

        quantidade_ignorados
          AS quantidadeIgnorados,

        quantidade_erros
          AS quantidadeErros,

        erro_geral
          AS erroGeral,

        iniciado_em
          AS iniciadoEm,

        finalizado_em
          AS finalizadoEm

      FROM sincronizacoes_secullum

      ORDER BY id DESC
      LIMIT ?
    `)
    .all(
      limiteSeguro
    ) as unknown as
      SincronizacaoSecullumListada[];
}

export function listarItensSincronizacaoSecullum(
  sincronizacaoId: number
): ItemSincronizacaoSecullum[] {
  return database
    .prepare(`
      SELECT
        funcionario_id
          AS funcionarioId,

        funcionario_nome
          AS funcionarioNome,

        numero_folha
          AS numeroFolha,

        status,

        marcacoes_sincronizadas
          AS marcacoesSincronizadas,

        motivo

      FROM itens_sincronizacao_secullum

      WHERE sincronizacao_id = ?

      ORDER BY
        funcionario_nome
    `)
    .all(
      sincronizacaoId
    ) as unknown as
      ItemSincronizacaoSecullum[];
}
