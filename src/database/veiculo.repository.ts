import { database } from "./database.js";

export interface Veiculo {
  id: number;
  placa: string;
  descricao: string | null;
  ativo: number;
  criadoEm: string;
  atualizadoEm: string;
}

export interface NovoVeiculo {
  placa: string;
  descricao?: string;
}

export function normalizarPlaca(
  placa: string
): string {
  return placa
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function validarPlaca(placa: string): void {
  if (placa.length !== 7) {
    throw new Error(
      "A placa deve possuir 7 caracteres."
    );
  }
}

export function cadastrarVeiculo(
  dados: NovoVeiculo
): Veiculo {
  const placa =
    normalizarPlaca(dados.placa);

  validarPlaca(placa);

  const veiculoExistente =
    buscarVeiculoPorPlaca(placa);

  if (veiculoExistente) {
    throw new Error(
      "Já existe um veículo cadastrado com esta placa."
    );
  }

  const resultado = database
    .prepare(`
      INSERT INTO veiculos (
        placa,
        descricao
      )
      VALUES (?, ?)
    `)
    .run(
      placa,
      dados.descricao?.trim() || null
    );

  return buscarVeiculoPorId(
    Number(resultado.lastInsertRowid)
  )!;
}

export function garantirVeiculoPorPlaca(
  placaRecebida: string,
  descricao?: string
): Veiculo {
  const placa =
    normalizarPlaca(placaRecebida);

  validarPlaca(placa);

  const veiculoExistente =
    buscarVeiculoPorPlaca(placa);

  if (veiculoExistente) {
    /*
     * Se o veículo já existia, apenas o
     * reativamos. Não alteramos a descrição
     * preenchida manualmente pelo usuário.
     */
    if (!veiculoExistente.ativo) {
      database
        .prepare(`
          UPDATE veiculos
          SET
            ativo = 1,
            atualizado_em =
              CURRENT_TIMESTAMP
          WHERE id = ?
        `)
        .run(veiculoExistente.id);

      return buscarVeiculoPorId(
        veiculoExistente.id
      )!;
    }

    return veiculoExistente;
  }

  const resultado = database
    .prepare(`
      INSERT INTO veiculos (
        placa,
        descricao,
        ativo
      )
      VALUES (?, ?, 1)
    `)
    .run(
      placa,
      descricao?.trim() || null
    );

  return buscarVeiculoPorId(
    Number(resultado.lastInsertRowid)
  )!;
}

export function listarVeiculos():
  Veiculo[] {
  return database
    .prepare(`
      SELECT
        id,
        placa,
        descricao,
        ativo,

        criado_em
          AS criadoEm,

        atualizado_em
          AS atualizadoEm

      FROM veiculos

      ORDER BY
        ativo DESC,
        placa
    `)
    .all() as unknown as Veiculo[];
}

export function buscarVeiculoPorId(
  id: number
): Veiculo | undefined {
  return database
    .prepare(`
      SELECT
        id,
        placa,
        descricao,
        ativo,

        criado_em
          AS criadoEm,

        atualizado_em
          AS atualizadoEm

      FROM veiculos
      WHERE id = ?
    `)
    .get(id) as Veiculo | undefined;
}

export function buscarVeiculoPorPlaca(
  placaRecebida: string
): Veiculo | undefined {
  const placa =
    normalizarPlaca(placaRecebida);

  return database
    .prepare(`
      SELECT
        id,
        placa,
        descricao,
        ativo,

        criado_em
          AS criadoEm,

        atualizado_em
          AS atualizadoEm

      FROM veiculos
      WHERE UPPER(
        REPLACE(
          REPLACE(placa, '-', ''),
          ' ',
          ''
        )
      ) = ?
      LIMIT 1
    `)
    .get(placa) as Veiculo | undefined;
}

export function alterarStatusVeiculo(
  id: number,
  ativo: boolean
): boolean {
  const resultado = database
    .prepare(`
      UPDATE veiculos
      SET
        ativo = ?,
        atualizado_em =
          CURRENT_TIMESTAMP
      WHERE id = ?
    `)
    .run(
      ativo ? 1 : 0,
      id
    );

  return resultado.changes > 0;
}