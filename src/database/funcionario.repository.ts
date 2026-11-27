import { database } from "./database.js";
import { dataContratoValida, listarContratos } from "../services/contrato-funcionario.service.js";

interface FuncionarioSituacao {
  id: number;
  nome: string;
  admissao: string | null;
  desligamento: string | null;
  ativo: number;
}

export interface FuncionarioAtivoSecullum {
  numeroFolha: string;
  nome: string;
  admissao: string | null;
  desligamento?: string | null;
  funcao: string | null;
  departamento: string | null;
  empresa?: string | null;
  empresaIdSecullum?: string | null;
  ativo?: boolean;
}

export interface ResultadoSincronizacaoCadastros {
  recebidos: number;
  inseridos: number;
  atualizados: number;
  desativados: number;
}

function dataIsoValida(data: string): boolean {
  return dataContratoValida(data);
}

export function registrarDesligamento(
  funcionarioId: number,
  dataDesligamento: string
): FuncionarioSituacao {
  if (!dataIsoValida(dataDesligamento)) {
    throw new Error(
      "A data de desligamento deve estar no formato AAAA-MM-DD."
    );
  }

  const funcionario = database
    .prepare(`
      SELECT
        id,
        nome,
        admissao,
        desligamento,
        ativo
      FROM funcionarios
      WHERE id = ?
    `)
    .get(
      funcionarioId
    ) as FuncionarioSituacao | undefined;

  if (!funcionario) {
    throw new Error(
      "Funcionário não encontrado."
    );
  }

  if (
    funcionario.admissao &&
    dataDesligamento < funcionario.admissao
  ) {
    throw new Error(
      "A data de desligamento não pode ser anterior à admissão."
    );
  }

  database
    .prepare(`
      UPDATE funcionarios
      SET
        ativo = 0,
        desligamento = ?,
        atualizado_em = CURRENT_TIMESTAMP
      WHERE id = ?
    `)
    .run(
      dataDesligamento,
      funcionarioId
    );

  return {
    ...funcionario,
    ativo: 0,
    desligamento: dataDesligamento,
  };
}

export function reativarFuncionario(
  funcionarioId: number
): FuncionarioSituacao {
  const funcionario = database
    .prepare(`
      SELECT
        id,
        nome,
        admissao,
        desligamento,
        ativo
      FROM funcionarios
      WHERE id = ?
    `)
    .get(
      funcionarioId
    ) as FuncionarioSituacao | undefined;

  if (!funcionario) {
    throw new Error(
      "Funcionário não encontrado."
    );
  }

  database
    .prepare(`
      UPDATE funcionarios
      SET
        ativo = 1,
        desligamento = NULL,
        atualizado_em = CURRENT_TIMESTAMP
      WHERE id = ?
    `)
    .run(funcionarioId);

  return {
    ...funcionario,
    ativo: 1,
    desligamento: null,
  };
}

export function recontratarFuncionario(funcionarioId: number, admissao: string) {
  if (!dataContratoValida(admissao)) throw new Error("Informe uma nova admissão válida.");
  database.exec("BEGIN IMMEDIATE");
  try {
    const anterior = database.prepare("SELECT * FROM funcionarios WHERE id=?").get(funcionarioId);
    if (!anterior || !anterior.desligamento) throw new Error("Encerre e confira o vínculo anterior antes da recontratação.");
    const contratos = listarContratos(funcionarioId);
    if (contratos.some(c => !c.desligamento || c.desligamento >= admissao)) throw new Error("A nova admissão sobrepõe um vínculo existente. Revise as datas.");
    database.prepare("INSERT INTO contratos_funcionario(funcionario_id,admissao,origem) VALUES (?,?,'RECONTRATACAO')").run(funcionarioId,admissao);
    database.prepare("UPDATE funcionarios SET admissao=?,desligamento=NULL,ativo=1,atualizado_em=CURRENT_TIMESTAMP WHERE id=?").run(admissao,funcionarioId);
    database.exec("COMMIT");
    return { funcionarioId, contratos: listarContratos(funcionarioId) };
  } catch (error) { database.exec("ROLLBACK"); throw error; }
}

export function excluirFuncionarioPermanentemente(
  funcionarioId: number
): void {
  const funcionario = database
    .prepare(`
      SELECT id, nome
      FROM funcionarios
      WHERE id = ?
    `)
    .get(funcionarioId) as {
      id: number;
      nome: string;
    } | undefined;

  if (!funcionario) {
    throw new Error(
      "Funcionário não encontrado."
    );
  }

  const vinculoEquipe = database
    .prepare(`
      SELECT integrante.id
      FROM integrantes_formacao integrante

      INNER JOIN formacoes_equipe formacao
        ON formacao.id =
          integrante.formacao_id

      WHERE integrante.funcionario_id = ?
        OR formacao.lider_id = ?
      LIMIT 1
    `)
    .get(
      funcionarioId,
      funcionarioId
    );

  if (vinculoEquipe) {
    throw new Error(
      "Este funcionário possui histórico em equipes e não pode ser excluído. Registre o desligamento."
    );
  }

  const ajusteRastreador = database
    .prepare(`
      SELECT id
      FROM ajustes_rastreador_funcionario
      WHERE funcionario_id = ?
      LIMIT 1
    `)
    .get(funcionarioId);

  if (ajusteRastreador) {
    throw new Error(
      "Este funcionário possui ajustes no rastreador e não pode ser excluído."
    );
  }

  database.exec("BEGIN");

  try {
    database
      .prepare(`
        DELETE FROM cartoes_importados
        WHERE funcionario_id = ?
      `)
      .run(funcionarioId);

    database
      .prepare(`
        DELETE FROM funcionarios
        WHERE id = ?
      `)
      .run(funcionarioId);

    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

export function obterUsoRastreador(
  funcionarioId: number
): boolean {
  const funcionario = database
    .prepare(`
      SELECT id
      FROM funcionarios
      WHERE id = ?
    `)
    .get(funcionarioId);

  if (!funcionario) {
    throw new Error(
      "Funcionário não encontrado."
    );
  }

  const configuracao = database
    .prepare(`
      SELECT usa_rastreador AS usaRastreador
      FROM configuracoes_funcionario
      WHERE funcionario_id = ?
    `)
    .get(funcionarioId) as {
      usaRastreador: number;
    } | undefined;

  /*
   * Funcionários novos começam sem
   * rastreador. A utilização precisa ser
   * habilitada explicitamente.
   */
  return configuracao
    ? Boolean(configuracao.usaRastreador)
    : false;
}

export function atualizarUsoRastreador(
  funcionarioId: number,
  usaRastreador: boolean
): boolean {
  const funcionario = database
    .prepare(`
      SELECT id
      FROM funcionarios
      WHERE id = ?
    `)
    .get(funcionarioId);

  if (!funcionario) {
    throw new Error(
      "Funcionário não encontrado."
    );
  }

  database
    .prepare(`
      INSERT INTO configuracoes_funcionario (
        funcionario_id,
        usa_rastreador
      )
      VALUES (?, ?)

      ON CONFLICT(funcionario_id) DO UPDATE SET
        usa_rastreador =
          excluded.usa_rastreador,
        atualizado_em =
          CURRENT_TIMESTAMP
    `)
    .run(
      funcionarioId,
      usaRastreador ? 1 : 0
    );

  return usaRastreador;
}

export function sincronizarCadastrosFuncionarios(
  funcionarios:
    FuncionarioAtivoSecullum[]
): ResultadoSincronizacaoCadastros {
  let inseridos = 0;
  let atualizados = 0;
  let desativados = 0;

  database.exec("BEGIN");

  try {
    const localizarFuncionario =
      database.prepare(`
        SELECT
          id,
          ativo
        FROM funcionarios
        WHERE numero_folha = ?
      `);

    const salvarFuncionario =
      database.prepare(`
        INSERT INTO funcionarios (
          numero_folha,
          nome,
          admissao,
          desligamento,
          funcao,
          departamento,
          empresa,
          empresa_id_secullum,
          ativo
        )
        VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?
        )

        ON CONFLICT(numero_folha)
        DO UPDATE SET
          nome = excluded.nome,
          admissao = excluded.admissao,
          desligamento =
            excluded.desligamento,
          funcao = excluded.funcao,
          departamento =
            excluded.departamento,
          empresa = excluded.empresa,
          empresa_id_secullum =
            excluded.empresa_id_secullum,
          ativo = excluded.ativo,
          atualizado_em =
            CURRENT_TIMESTAMP
      `);

    const salvarConfiguracaoInicial =
      database.prepare(`
        INSERT OR IGNORE INTO
          configuracoes_funcionario (
            funcionario_id,
            usa_rastreador
          )
        VALUES (?, 0)
      `);

    for (
      const funcionario of
      funcionarios
    ) {
      const existente =
        localizarFuncionario.get(
          funcionario.numeroFolha
        ) as {
          id: number;
          ativo: number;
        } | undefined;

      const ativo =
        funcionario.ativo === false
          ? 0
          : 1;

      if(existente && funcionario.admissao){
        const contratos=listarContratos(existente.id);
        const correspondente=contratos.find(c=>c.admissao===funcionario.admissao);
        if(correspondente?.desligamento && !funcionario.desligamento)throw new Error("O cadastro externo removeu um desligamento conhecido. Confira o vínculo e escolha desfazer desligamento ou registrar recontratação antes de sincronizar.");
        if(contratos.some(c=>c.admissao && c.admissao>funcionario.admissao!)){
          if(!correspondente)throw new Error("Vínculo histórico desconhecido. Confira a identidade e as datas antes de sincronizar.");
          database.prepare("UPDATE contratos_funcionario SET desligamento=? WHERE id=?").run(funcionario.desligamento??null,correspondente.id);
          atualizados++;
          continue; // Consulta histórica não substitui o vínculo atual da pessoa.
        }
      }

      salvarFuncionario.run(
        funcionario.numeroFolha,
        funcionario.nome,
        funcionario.admissao,
        funcionario.desligamento ?? null,
        funcionario.funcao,
        funcionario.departamento,
        funcionario.empresa ?? null,
        funcionario.empresaIdSecullum ??
          null,
        ativo
      );

      const funcionarioSalvo =
        localizarFuncionario.get(
          funcionario.numeroFolha
        ) as {
          id: number;
          ativo: number;
        } | undefined;

      if (!funcionarioSalvo) {
        throw new Error(
          `Não foi possível salvar o funcionário ${funcionario.nome}.`
        );
      }

      if (existente) {
        atualizados += 1;

        if (
          existente.ativo === 1 &&
          ativo === 0
        ) {
          desativados += 1;
        }
      } else {
        inseridos += 1;

        salvarConfiguracaoInicial.run(
          funcionarioSalvo.id
        );
      }
    }

    database.exec("COMMIT");

    return {
      recebidos:
        funcionarios.length,

      inseridos,
      atualizados,
      desativados,
    };
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}
