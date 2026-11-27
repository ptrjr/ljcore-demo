import { database } from "./database.js";

export interface Equipe {
  id: number;
  nome: string;
  ativo: number;
  criadoEm: string;
  atualizadoEm: string;
  quantidadeFormacoes: number;
}

export function cadastrarEquipe(nomeInformado: string): Equipe {
  const nome = nomeInformado.trim().toUpperCase();

  if (nome.length < 2) {
    throw new Error(
      "O nome da equipe deve possuir pelo menos 2 caracteres."
    );
  }

  const resultado = database
    .prepare(`
      INSERT INTO equipes (nome)
      VALUES (?)
    `)
    .run(nome);

  return buscarEquipePorId(
    Number(resultado.lastInsertRowid)
  )!;
}

export function listarEquipes(): Equipe[] {
  return database
    .prepare(`
      SELECT
        e.id,
        e.nome,
        e.ativo,
        e.criado_em AS criadoEm,
        e.atualizado_em AS atualizadoEm,
        COUNT(f.id) AS quantidadeFormacoes
      FROM equipes e

      LEFT JOIN formacoes_equipe f
        ON f.equipe_id = e.id

      GROUP BY e.id
      ORDER BY e.ativo DESC, e.nome
    `)
    .all() as unknown as Equipe[];
}

export function buscarEquipePorId(
  id: number
): Equipe | undefined {
  return database
    .prepare(`
      SELECT
        e.id,
        e.nome,
        e.ativo,
        e.criado_em AS criadoEm,
        e.atualizado_em AS atualizadoEm,
        COUNT(f.id) AS quantidadeFormacoes
      FROM equipes e

      LEFT JOIN formacoes_equipe f
        ON f.equipe_id = e.id

      WHERE e.id = ?
      GROUP BY e.id
    `)
    .get(id) as Equipe | undefined;
}

export function alterarStatusEquipe(
  id: number,
  ativo: boolean
): boolean {
  const resultado = database
    .prepare(`
      UPDATE equipes
      SET
        ativo = ?,
        atualizado_em = CURRENT_TIMESTAMP
      WHERE id = ?
    `)
    .run(ativo ? 1 : 0, id);

  return resultado.changes > 0;
}