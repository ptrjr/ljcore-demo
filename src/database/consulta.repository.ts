import { database } from "./database.js";

export interface FuncionarioListado {
  id: number;
  numeroFolha: string;
  nome: string;
  admissao: string | null;
  desligamento: string | null;
  funcao: string | null;
  departamento: string | null;
  ativo: number;
  usaRastreador: number;
  quantidadeCartoes: number;
  ultimaImportacao: string | null;
}

export interface CartaoListado {
  id: number;
  arquivoOriginal: string;
  periodoInicio: string;
  periodoFim: string;
  importadoEm: string;
  quantidadeMarcacoes: number;
}

export function listarFuncionarios():
  FuncionarioListado[] {
  return database
    .prepare(`
      SELECT
        funcionario.id,

        funcionario.numero_folha
          AS numeroFolha,

        funcionario.nome,
        funcionario.admissao,
        funcionario.desligamento,
        funcionario.funcao,
        funcionario.departamento,
        funcionario.ativo,

        COALESCE(
          configuracao.usa_rastreador,
          0
        ) AS usaRastreador,

        COUNT(
          DISTINCT cartao.id
        ) AS quantidadeCartoes,

        MAX(
          cartao.importado_em
        ) AS ultimaImportacao

      FROM funcionarios funcionario

      LEFT JOIN cartoes_importados cartao
        ON cartao.funcionario_id =
          funcionario.id

      LEFT JOIN configuracoes_funcionario configuracao
        ON configuracao.funcionario_id =
          funcionario.id

      GROUP BY
        funcionario.id,
        configuracao.usa_rastreador

      ORDER BY funcionario.nome
    `)
    .all() as unknown as FuncionarioListado[];
}

export function listarCartoesDoFuncionario(
  funcionarioId: number
): CartaoListado[] {
  return database
    .prepare(`
      SELECT
        cartao.id,

        cartao.arquivo_original
          AS arquivoOriginal,

        cartao.periodo_inicio
          AS periodoInicio,

        cartao.periodo_fim
          AS periodoFim,

        cartao.importado_em
          AS importadoEm,

        COUNT(
          marcacao.id
        ) AS quantidadeMarcacoes

      FROM cartoes_importados cartao

      LEFT JOIN marcacoes_secullum marcacao
        ON marcacao.cartao_id =
          cartao.id

      WHERE cartao.funcionario_id = ?

      GROUP BY cartao.id

      ORDER BY cartao.periodo_inicio DESC
    `)
    .all(
      funcionarioId
    ) as unknown as CartaoListado[];
}