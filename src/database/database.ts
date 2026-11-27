import { snapshotSQLite } from "../services/snapshot-sqlite.service.js";
import { instalarProtecaoFechamentos } from "./protecao-fechamento.js";
import { caminhoBanco } from "../ambiente.js";
import { DatabaseSync } from "node:sqlite";

const caminhoDoBanco = caminhoBanco();
export const database = new DatabaseSync(caminhoDoBanco);

function permitirRecursosTerceirizados(): void {
  const colunas=database.prepare('PRAGMA table_info(formacoes_equipe)').all() as unknown as Array<{name:string;notnull:number}>;
  if (!colunas.some(c=>['lider_id','veiculo_id'].includes(c.name)&&c.notnull)) return;
  const original=database.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='formacoes_equipe'").get() as {sql:string};
  const objetos=database.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='formacoes_equipe' AND type IN ('index','trigger') AND sql IS NOT NULL").all() as unknown as Array<{sql:string}>;
  const sequencia=database.prepare("SELECT seq FROM sqlite_sequence WHERE name='formacoes_equipe'").get() as {seq:number}|undefined;
  const quantidade=database.prepare('SELECT COUNT(*) AS n FROM formacoes_equipe').get() as {n:number};
  const nomes=colunas.map(c=>`"${c.name}"`).join(',');
  const sql=original.sql.replace(/CREATE TABLE\s+(?:"formacoes_equipe"|formacoes_equipe)/i,'CREATE TABLE formacoes_recursos_opcionais')
    .replace(/(veiculo_id\s+INTEGER)\s+NOT NULL/i,'$1').replace(/(lider_id\s+INTEGER)\s+NOT NULL/i,'$1');
  // SQLite exige cópia transacional para relaxar NOT NULL. Preserva IDs, sequência,
  // índices, triggers e todos os filhos; qualquer divergência desfaz a operação.
  database.exec('PRAGMA legacy_alter_table=ON; PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE');
  try {
    database.exec(sql);
    database.exec(`INSERT INTO formacoes_recursos_opcionais (${nomes}) SELECT ${nomes} FROM formacoes_equipe`);
    const copia=database.prepare('SELECT COUNT(*) AS n FROM formacoes_recursos_opcionais').get() as {n:number};
    if(copia.n!==quantidade.n) throw new Error('Migração de recursos cancelada: quantidade de escalações divergente.');
    database.exec('DROP TABLE formacoes_equipe; ALTER TABLE formacoes_recursos_opcionais RENAME TO formacoes_equipe');
    for(const objeto of objetos) database.exec(objeto.sql);
    if(sequencia) database.prepare("UPDATE sqlite_sequence SET seq=MAX(seq,?) WHERE name='formacoes_equipe'").run(sequencia.seq);
    if(database.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Migração de recursos cancelada: vínculos inconsistentes.');
    database.exec('COMMIT');
  } catch(error) {database.exec('ROLLBACK');throw error;}
  finally {database.exec('PRAGMA foreign_keys=ON; PRAGMA legacy_alter_table=OFF');}
}

export function inicializarBanco(): void {
  const versao = Number(database.prepare("PRAGMA user_version").get()?.user_version);
  if(versao>20261020)throw new Error("Este banco pertence a uma versão mais recente. Use uma versão compatível do aplicativo; não faça downgrade do banco em uso.");
  const existente = database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='funcionarios'").get();
  if (existente && versao < 20261020) snapshotSQLite(database, "pre-migracao");

  database.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS configuracoes (
      chave TEXT PRIMARY KEY,
      valor TEXT NOT NULL,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS funcionarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      numero_folha TEXT UNIQUE,
      nome TEXT NOT NULL,
      admissao TEXT,
      desligamento TEXT,
      funcao TEXT,
      departamento TEXT,
      empresa TEXT,
      empresa_id_secullum TEXT,
      ativo INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS configuracoes_funcionario (
      funcionario_id INTEGER PRIMARY KEY,
      usa_rastreador INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (funcionario_id)
        REFERENCES funcionarios(id)
        ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cartoes_importados (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      funcionario_id INTEGER NOT NULL,
      arquivo_original TEXT NOT NULL,
      periodo_inicio TEXT NOT NULL,
      periodo_fim TEXT NOT NULL,
      importado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (funcionario_id)
        REFERENCES funcionarios(id),

      UNIQUE (
        funcionario_id,
        periodo_inicio,
        periodo_fim
      )
    );

    CREATE TABLE IF NOT EXISTS marcacoes_secullum (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cartao_id INTEGER NOT NULL,
      funcionario_id INTEGER NOT NULL,
      data TEXT NOT NULL,
      status_dia TEXT,

      entrada_1 TEXT,
      saida_1 TEXT,
      entrada_2 TEXT,
      saida_2 TEXT,
      entrada_3 TEXT,
      saida_3 TEXT,

      entrada_1_original TEXT,
      saida_1_original TEXT,
      entrada_2_original TEXT,
      saida_2_original TEXT,
      entrada_3_original TEXT,
      saida_3_original TEXT,

      horas_normais_minutos INTEGER,
      horas_extras_minutos INTEGER,
      faltas_minutos INTEGER,
      dsr_minutos INTEGER,
      carga_minutos INTEGER,

      FOREIGN KEY (cartao_id)
        REFERENCES cartoes_importados(id)
        ON DELETE CASCADE,

      FOREIGN KEY (funcionario_id)
        REFERENCES funcionarios(id),

      UNIQUE (
        cartao_id,
        data
      )
    );

    CREATE TABLE IF NOT EXISTS ajustes_secullum (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  funcionario_id INTEGER NOT NULL,
  competencia TEXT NOT NULL,
  data_marcacao TEXT NOT NULL,
  campos_alterados_json TEXT NOT NULL,
  valores_anteriores_json TEXT NOT NULL,
  valores_novos_json TEXT NOT NULL,
  quantidade_campos_alterados INTEGER NOT NULL,
  detectado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (funcionario_id)
    REFERENCES funcionarios(id)
    ON DELETE CASCADE,

  CHECK (
    quantidade_campos_alterados > 0
  )
);

    CREATE TABLE IF NOT EXISTS feriados (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      data TEXT NOT NULL UNIQUE,
      descricao TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS excecoes_calendario (
      data TEXT PRIMARY KEY,
      tipo TEXT NOT NULL,
      descricao TEXT NOT NULL,
      carga_obrigatoria_minutos INTEGER NOT NULL,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CHECK (
        tipo IN (
          'FERIADO',
          'FOLGA_COMPENSADA',
          'DIA_UTIL_EXCEPCIONAL',
          'OUTRO'
        )
      ),

      CHECK (
        carga_obrigatoria_minutos >= 0
      )
    );

    CREATE TABLE IF NOT EXISTS veiculos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      placa TEXT NOT NULL UNIQUE,
      descricao TEXT,
      ativo INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS equipes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL UNIQUE,
      ativo INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS formacoes_equipe (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      equipe_id INTEGER NOT NULL,
      veiculo_id INTEGER NOT NULL,
      lider_id INTEGER NOT NULL,
      data_inicio TEXT NOT NULL,
      data_fim TEXT,

      FOREIGN KEY (equipe_id)
        REFERENCES equipes(id),

      FOREIGN KEY (veiculo_id)
        REFERENCES veiculos(id),

      FOREIGN KEY (lider_id)
        REFERENCES funcionarios(id),

      CHECK (
        data_fim IS NULL OR
        data_fim >= data_inicio
      )
    );

    CREATE TABLE IF NOT EXISTS integrantes_formacao (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      formacao_id INTEGER NOT NULL,
      funcionario_id INTEGER NOT NULL,

      FOREIGN KEY (formacao_id)
        REFERENCES formacoes_equipe(id)
        ON DELETE CASCADE,

      FOREIGN KEY (funcionario_id)
        REFERENCES funcionarios(id),

      UNIQUE (
        formacao_id,
        funcionario_id
      )
    );

    CREATE TABLE IF NOT EXISTS terceirizados (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL COLLATE NOCASE UNIQUE,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS terceirizados_formacao (
      formacao_id INTEGER NOT NULL REFERENCES formacoes_equipe(id) ON DELETE CASCADE,
      terceirizado_id INTEGER NOT NULL REFERENCES terceirizados(id),
      PRIMARY KEY (formacao_id, terceirizado_id)
    );

    CREATE TABLE IF NOT EXISTS jornadas_rastreador (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      formacao_id INTEGER NOT NULL,
      data TEXT NOT NULL,
      entrada_1 TEXT,
      saida_1 TEXT,
      entrada_2 TEXT,
      saida_2 TEXT,
      observacao TEXT,
      conferido INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (formacao_id)
        REFERENCES formacoes_equipe(id)
        ON DELETE CASCADE,

      UNIQUE (
        formacao_id,
        data
      )
    );

    CREATE TABLE IF NOT EXISTS ajustes_rastreador_funcionario (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jornada_rastreador_id INTEGER NOT NULL,
      funcionario_id INTEGER NOT NULL,
      entrada_1 TEXT,
      saida_1 TEXT,
      entrada_2 TEXT,
      saida_2 TEXT,
      observacao TEXT,
      conferido INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (jornada_rastreador_id)
        REFERENCES jornadas_rastreador(id)
        ON DELETE CASCADE,

      FOREIGN KEY (funcionario_id)
        REFERENCES funcionarios(id),

      UNIQUE (
        jornada_rastreador_id,
        funcionario_id
      )
    );

    CREATE TABLE IF NOT EXISTS fechamentos_mensais (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      funcionario_id INTEGER NOT NULL,
      ano INTEGER NOT NULL,
      mes INTEGER NOT NULL,
      fonte_horas_efetivas TEXT NOT NULL,
      carga_obrigatoria_minutos INTEGER NOT NULL,
      horas_efetivas_minutos INTEGER NOT NULL,
      horas_secullum_minutos INTEGER NOT NULL,
      horas_rastreador_minutos INTEGER NOT NULL,
      horas_extras_minutos INTEGER NOT NULL,
      faltas_minutos INTEGER NOT NULL,
      diferenca_rastreador_secullum_minutos INTEGER NOT NULL,
      saldo_mensal_minutos INTEGER NOT NULL,
      dados_json TEXT NOT NULL,
      fechado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (funcionario_id)
        REFERENCES funcionarios(id),

      UNIQUE (
        funcionario_id,
        ano,
        mes
      ),

      CHECK (
        mes BETWEEN 1 AND 12
      ),

      CHECK (
        fonte_horas_efetivas IN (
          'RASTREADOR',
          'SECULLUM'
        )
      )
    );

    CREATE TABLE IF NOT EXISTS sincronizacoes_secullum (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo TEXT NOT NULL,
      ano INTEGER NOT NULL,
      mes INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'INICIADA',
      quantidade_ativos INTEGER NOT NULL DEFAULT 0,
      quantidade_sincronizados INTEGER NOT NULL DEFAULT 0,
      quantidade_ignorados INTEGER NOT NULL DEFAULT 0,
      quantidade_erros INTEGER NOT NULL DEFAULT 0,
      erro_geral TEXT,
      iniciado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      finalizado_em TEXT,

      CHECK (
        tipo IN (
          'INDIVIDUAL',
          'LOTE',
          'AUTOMATICA'
        )
      ),

      CHECK (
        status IN (
          'INICIADA',
          'SUCESSO',
          'PARCIAL',
          'ERRO'
        )
      ),

      CHECK (
        mes BETWEEN 1 AND 12
      )
    );

    CREATE TABLE IF NOT EXISTS itens_sincronizacao_secullum (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sincronizacao_id INTEGER NOT NULL,
      funcionario_id INTEGER,
      funcionario_nome TEXT NOT NULL,
      numero_folha TEXT,
      status TEXT NOT NULL,
      marcacoes_sincronizadas INTEGER NOT NULL DEFAULT 0,
      motivo TEXT,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (sincronizacao_id)
        REFERENCES sincronizacoes_secullum(id)
        ON DELETE CASCADE,

      FOREIGN KEY (funcionario_id)
        REFERENCES funcionarios(id)
        ON DELETE SET NULL,

      CHECK (
        status IN (
          'SINCRONIZADO',
          'IGNORADO',
          'ERRO'
        )
      )
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'jornada_diaria_minutos',
      '528'
    );
  `);

  const colunasJornadas = database.prepare(
    "PRAGMA table_info(jornadas_rastreador)"
  ).all() as unknown as Array<{ name: string }>;
  if (!colunasJornadas.some((coluna) => coluna.name === "origem")) {
    database.exec("BEGIN");
    try {
      database.exec(`
        ALTER TABLE jornadas_rastreador
          ADD COLUMN origem TEXT NOT NULL DEFAULT 'MANUAL'
          CHECK (origem IN ('MANUAL', 'KHRONOS'));
        UPDATE jornadas_rastreador
        SET origem = 'KHRONOS'
        WHERE observacao LIKE 'Sugestão automática gerada pelo Khronos.%';
      `);
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }

  database.exec(`
    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'sincronizacao_secullum_automatica_ativa',
      '0'
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'sincronizacao_secullum_horario',
      '06:00'
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'sincronizacao_secullum_ultima_tentativa',
      ''
    );
  `);

  const colunasFuncionarios =
  database
    .prepare(`
      PRAGMA table_info(
        funcionarios
      )
    `)
    .all() as unknown as Array<{
      name: string;
    }>;

const nomesColunasFuncionarios =
  new Set(
    colunasFuncionarios.map(
      (coluna) => coluna.name
    )
  );

if (
  !nomesColunasFuncionarios.has(
    "empresa"
  )
) {
  database.exec(`
    ALTER TABLE funcionarios
    ADD COLUMN empresa TEXT
  `);
}

if (
  !nomesColunasFuncionarios.has(
    "empresa_id_secullum"
  )
) {
  database.exec(`
    ALTER TABLE funcionarios
    ADD COLUMN empresa_id_secullum TEXT
  `);
}

  const colunasFechamento =
    database
      .prepare(`
        PRAGMA table_info(
          fechamentos_mensais
        )
      `)
      .all() as unknown as Array<{
        name: string;
      }>;

  const nomesColunas =
    new Set(
      colunasFechamento.map(
        (coluna) =>
          coluna.name
      )
    );

  if (
    !nomesColunas.has(
      "status"
    )
  ) {
    database.exec(`
      ALTER TABLE fechamentos_mensais
      ADD COLUMN status TEXT NOT NULL
      DEFAULT 'FECHADA'
    `);
  }

  if (
    !nomesColunas.has(
      "justificativa_pendencia"
    )
  ) {
    database.exec(`
      ALTER TABLE fechamentos_mensais
      ADD COLUMN justificativa_pendencia TEXT
    `);
  }

  const colunasMarcacoes =
    database
      .prepare(`
        PRAGMA table_info(
          marcacoes_secullum
        )
      `)
      .all() as unknown as Array<{
        name: string;
      }>;

  const nomesColunasMarcacoes =
    new Set(
      colunasMarcacoes.map(
        (coluna) =>
          coluna.name
      )
    );

  const novasColunasMarcacoes = [
    "entrada_1_original",
    "saida_1_original",
    "entrada_2_original",
    "saida_2_original",
    "entrada_3",
    "saida_3",
    "entrada_3_original",
    "saida_3_original",
  ];

  for (
    const coluna of
    novasColunasMarcacoes
  ) {
    if (
      !nomesColunasMarcacoes.has(
        coluna
      )
    ) {
      database.exec(`
        ALTER TABLE marcacoes_secullum
        ADD COLUMN ${coluna} TEXT
      `);
    }
  }

    /*
   * Evolução das formações para
   * escalações operacionais completas.
   *
   * As colunas e tabelas são adicionadas
   * sem apagar formações, jornadas,
   * integrantes ou veículos existentes.
   */
  const colunasFormacoes =
    database
      .prepare(`
        PRAGMA table_info(
          formacoes_equipe
        )
      `)
      .all() as unknown as Array<{
        name: string;
      }>;

  const nomesColunasFormacoes =
    new Set(
      colunasFormacoes.map(
        (coluna) =>
          coluna.name
      )
    );

  const novasColunasFormacoes = [
    { nome:"equipe_terceirizada", definicao:"equipe_terceirizada INTEGER NOT NULL DEFAULT 0 CHECK(equipe_terceirizada IN (0,1))" },
    { nome:"veiculo_terceirizado", definicao:"veiculo_terceirizado INTEGER NOT NULL DEFAULT 0 CHECK(veiculo_terceirizado IN (0,1))" },
    {
      nome:
        "servico",
      definicao:
        "servico TEXT",
    },
    {
      nome:
        "contratante",
      definicao:
        "contratante TEXT",
    },
    {
      nome:
        "localizacao_nome",
      definicao:
        "localizacao_nome TEXT",
    },
    {
      nome:
        "localizacao_url",
      definicao:
        "localizacao_url TEXT",
    },
    {
      nome:
        "data_fim_prevista",
      definicao:
        "data_fim_prevista TEXT",
    },
    {
      nome:
        "observacoes",
      definicao:
        "observacoes TEXT",
    },
    {
      nome:
        "status_aprovacao",
      definicao:
        (
          "status_aprovacao TEXT " +
          "NOT NULL DEFAULT 'RASCUNHO'"
        ),
    },
    {
      nome:
        "situacao_execucao",
      definicao:
        (
          "situacao_execucao TEXT " +
          "NOT NULL DEFAULT 'PLANEJADA'"
        ),
    },
    {
      nome:
        "motivo_rejeicao",
      definicao:
        "motivo_rejeicao TEXT",
    },
    {
      nome:
        "aprovado_em",
      definicao:
        "aprovado_em TEXT",
    },
    {
      nome:
        "criado_em",
      definicao:
        "criado_em TEXT",
    },
    {
      nome:
        "atualizado_em",
      definicao:
        "atualizado_em TEXT",
    },
  ];

  for (
    const coluna of
    novasColunasFormacoes
  ) {
    if (
      !nomesColunasFormacoes.has(
        coluna.nome
      )
    ) {
      database.exec(`
        ALTER TABLE formacoes_equipe
        ADD COLUMN ${coluna.definicao}
      `);
    }
  }

  permitirRecursosTerceirizados();

  database.exec(`
    /*
     * Registros antigos são considerados
     * aprovados, pois já faziam parte da
     * operação antes do novo fluxo.
     */
    UPDATE formacoes_equipe
    SET
      data_fim_prevista =
        COALESCE(
          data_fim_prevista,
          data_fim
        ),

      status_aprovacao =
        'APROVADA',

      situacao_execucao =
        CASE
          WHEN data_fim IS NULL
            THEN 'EM_ANDAMENTO'
          ELSE 'CONCLUIDA'
        END,

      criado_em =
        COALESCE(
          criado_em,
          CURRENT_TIMESTAMP
        ),

      atualizado_em =
        COALESCE(
          atualizado_em,
          CURRENT_TIMESTAMP
        )

    WHERE criado_em IS NULL;

    /*
     * Uma formação continua possuindo um
     * veículo principal para manter a
     * compatibilidade com o rastreador,
     * mas poderá receber outros veículos.
     */
    CREATE TABLE IF NOT EXISTS
      veiculos_formacao (
        id INTEGER
          PRIMARY KEY AUTOINCREMENT,

        formacao_id INTEGER NOT NULL,
        veiculo_id INTEGER NOT NULL,

        principal INTEGER
          NOT NULL DEFAULT 0,

        criado_em TEXT
          NOT NULL DEFAULT CURRENT_TIMESTAMP,

        FOREIGN KEY (formacao_id)
          REFERENCES formacoes_equipe(id)
          ON DELETE CASCADE,

        FOREIGN KEY (veiculo_id)
          REFERENCES veiculos(id),

        UNIQUE (
          formacao_id,
          veiculo_id
        ),

        CHECK (
          principal IN (0, 1)
        )
      );

    /*
     * Guarda toda alteração importante da
     * escalação. O usuário será associado
     * futuramente quando o login existir.
     */
    CREATE TABLE IF NOT EXISTS
      historico_formacoes_equipe (
        id INTEGER
          PRIMARY KEY AUTOINCREMENT,

        formacao_id INTEGER NOT NULL,
        tipo TEXT NOT NULL,
        descricao TEXT NOT NULL,

        dados_anteriores_json TEXT,
        dados_novos_json TEXT,

        usuario_id INTEGER,
        usuario_nome TEXT,

        criado_em TEXT
          NOT NULL DEFAULT CURRENT_TIMESTAMP,

        FOREIGN KEY (formacao_id)
          REFERENCES formacoes_equipe(id)
          ON DELETE CASCADE
      );

    /*
     * Migra o veículo já existente em cada
     * formação para a nova relação.
     */
    INSERT OR IGNORE INTO
      veiculos_formacao (
        formacao_id,
        veiculo_id,
        principal
      )

    SELECT
      id,
      veiculo_id,
      1

    FROM formacoes_equipe;

    CREATE INDEX IF NOT EXISTS
      indice_veiculos_formacao_formacao
    ON veiculos_formacao (
      formacao_id
    );

    CREATE INDEX IF NOT EXISTS
      indice_veiculos_formacao_veiculo
    ON veiculos_formacao (
      veiculo_id
    );

    CREATE INDEX IF NOT EXISTS
      indice_formacoes_periodo
    ON formacoes_equipe (
      data_inicio,
      data_fim_prevista,
      data_fim
    );

    CREATE INDEX IF NOT EXISTS
      indice_formacoes_aprovacao
    ON formacoes_equipe (
      status_aprovacao
    );

    CREATE INDEX IF NOT EXISTS
      indice_formacoes_execucao
    ON formacoes_equipe (
      situacao_execucao
    );

    CREATE INDEX IF NOT EXISTS
      indice_historico_formacoes
    ON historico_formacoes_equipe (
      formacao_id,
      criado_em
    );

    CREATE TABLE IF NOT EXISTS obras_planejadas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      contratante TEXT NOT NULL,
      servico TEXT NOT NULL,
      localizacao_nome TEXT,
      localizacao_url TEXT,
      observacoes TEXT,
      data_inicio TEXT,
      data_fim_prevista TEXT,
      escalacoes_necessarias INTEGER CHECK(escalacoes_necessarias BETWEEN 1 AND 99),
      situacao TEXT NOT NULL DEFAULT 'ATIVA' CHECK(situacao IN ('ATIVA', 'ADIADA', 'CANCELADA')),
      versao INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CHECK((data_inicio IS NULL AND data_fim_prevista IS NULL) OR
        (data_inicio IS NOT NULL AND data_fim_prevista IS NOT NULL AND data_fim_prevista >= data_inicio))
    );
    CREATE INDEX IF NOT EXISTS indice_obras_planejadas_periodo ON obras_planejadas(data_inicio, data_fim_prevista);
    CREATE TABLE IF NOT EXISTS historico_obras_planejadas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      obra_planejada_id INTEGER NOT NULL REFERENCES obras_planejadas(id),
      tipo TEXT NOT NULL,
      descricao TEXT NOT NULL,
      dados_anteriores_json TEXT,
      dados_novos_json TEXT NOT NULL,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS obras_formacao (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      formacao_id INTEGER NOT NULL REFERENCES formacoes_equipe(id) ON DELETE CASCADE,
      ordem INTEGER NOT NULL,
      servico TEXT NOT NULL,
      contratante TEXT NOT NULL,
      localizacao_nome TEXT,
      localizacao_url TEXT,
      observacoes TEXT,
      data_inicio TEXT NOT NULL,
      data_fim_prevista TEXT NOT NULL,
      UNIQUE(formacao_id, ordem),
      CHECK(data_fim_prevista >= data_inicio)
    );

    CREATE INDEX IF NOT EXISTS indice_obras_formacao_formacao
      ON obras_formacao(formacao_id, ordem);

    /* Registros anteriores passam a ter uma obra única, sem perda dos dados. */
    INSERT INTO obras_formacao (
      formacao_id, ordem, servico, contratante, localizacao_nome,
      localizacao_url, data_inicio, data_fim_prevista
    )
    SELECT f.id, 1,
      COALESCE(NULLIF(TRIM(f.servico), ''), e.nome),
      COALESCE(NULLIF(TRIM(f.contratante), ''), 'Não informado'),
      f.localizacao_nome, f.localizacao_url, f.data_inicio,
      COALESCE(f.data_fim_prevista, f.data_fim, f.data_inicio)
    FROM formacoes_equipe f
    JOIN equipes e ON e.id = f.equipe_id
    WHERE NOT EXISTS (
      SELECT 1 FROM obras_formacao o WHERE o.formacao_id = f.id
    );
  `);

  // Cadastros de planejamento agora podem existir sem previsão de execução.
  // A migração mantém IDs, dados, vínculos e histórico dos registros anteriores.
  const colunasPlanejamento = database.prepare("PRAGMA table_info(obras_planejadas)").all() as unknown as
    { name: string; notnull: number }[];
  if (colunasPlanejamento.some((coluna) => coluna.name === "data_inicio" && coluna.notnull)) {
    database.exec("PRAGMA foreign_keys = OFF");
    database.exec("BEGIN");
    try {
      database.exec(`
        CREATE TABLE obras_planejadas_sem_previsao (
          id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, contratante TEXT NOT NULL, servico TEXT NOT NULL,
          localizacao_nome TEXT, localizacao_url TEXT, observacoes TEXT, data_inicio TEXT, data_fim_prevista TEXT,
          escalacoes_necessarias INTEGER CHECK(escalacoes_necessarias BETWEEN 1 AND 99),
          situacao TEXT NOT NULL DEFAULT 'ATIVA' CHECK(situacao IN ('ATIVA', 'ADIADA', 'CANCELADA')),
          versao INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CHECK((data_inicio IS NULL AND data_fim_prevista IS NULL) OR
            (data_inicio IS NOT NULL AND data_fim_prevista IS NOT NULL AND data_fim_prevista >= data_inicio))
        );
        INSERT INTO obras_planejadas_sem_previsao SELECT * FROM obras_planejadas;
        DROP TABLE obras_planejadas;
        ALTER TABLE obras_planejadas_sem_previsao RENAME TO obras_planejadas;
        CREATE INDEX indice_obras_planejadas_periodo ON obras_planejadas(data_inicio, data_fim_prevista);
      `);
      if (database.prepare("PRAGMA foreign_key_check(obras_formacao)").all().length ||
        database.prepare("PRAGMA foreign_key_check(historico_obras_planejadas)").all().length) {
        throw new Error("Não foi possível migrar o planejamento preservando os vínculos existentes.");
      }
      database.exec("COMMIT");
    } catch (error) { database.exec("ROLLBACK"); throw error; }
    finally { database.exec("PRAGMA foreign_keys = ON"); }
  }

  const colunasObrasFormacao =
    database
      .prepare(`
        PRAGMA table_info(
          obras_formacao
        )
      `)
      .all() as unknown as Array<{
        name: string;
      }>;

  if (
    !colunasObrasFormacao.some(
      (coluna) =>
        coluna.name === "observacoes"
    )
  ) {
    database.exec(`
      ALTER TABLE obras_formacao
      ADD COLUMN observacoes TEXT
    `);
  }

  if (!colunasObrasFormacao.some((coluna) => coluna.name === "servicos_json")) {
    database.exec("ALTER TABLE obras_formacao ADD COLUMN servicos_json TEXT");
  }

  if (!colunasObrasFormacao.some((coluna) => coluna.name === "concluida")) {
    database.exec(`
      ALTER TABLE obras_formacao ADD COLUMN concluida INTEGER NOT NULL DEFAULT 0 CHECK(concluida IN (0, 1));
      UPDATE obras_formacao SET concluida = 1
      WHERE formacao_id IN (SELECT id FROM formacoes_equipe WHERE situacao_execucao = 'CONCLUIDA');
    `);
  }

  if (!colunasObrasFormacao.some((coluna) => coluna.name === "equipe_extra")) {
    database.exec("ALTER TABLE obras_formacao ADD COLUMN equipe_extra INTEGER NOT NULL DEFAULT 0 CHECK(equipe_extra IN (0,1))");
  }
  if (!colunasObrasFormacao.some((coluna) => coluna.name === "obra_planejada_id")) {
    database.exec("ALTER TABLE obras_formacao ADD COLUMN obra_planejada_id INTEGER REFERENCES obras_planejadas(id)");
  }
  if (!colunasObrasFormacao.some((coluna) => coluna.name === "nome")) {
    database.exec("ALTER TABLE obras_formacao ADD COLUMN nome TEXT");
  }
  if (!colunasObrasFormacao.some((coluna) => coluna.name === "obra_planejada_versao")) {
    database.exec("ALTER TABLE obras_formacao ADD COLUMN obra_planejada_versao INTEGER");
  }
  database.exec(`CREATE UNIQUE INDEX IF NOT EXISTS indice_obra_planejada_por_formacao
    ON obras_formacao(formacao_id, obra_planejada_id) WHERE obra_planejada_id IS NOT NULL`);
  if (!colunasObrasFormacao.some((coluna) => coluna.name === "reescala_obra_id")) {
    database.exec("ALTER TABLE obras_formacao ADD COLUMN reescala_obra_id INTEGER REFERENCES obras_formacao(id)");
  }
  database.exec("CREATE INDEX IF NOT EXISTS indice_reescala_obra ON obras_formacao(reescala_obra_id)");

  database.exec(`
    CREATE TABLE IF NOT EXISTS locais_referencia (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL UNIQUE,
      tipo TEXT NOT NULL,
      endereco TEXT,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      raio_metros INTEGER NOT NULL DEFAULT 200,
      ativo INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CHECK (
        tipo IN (
          'EMPRESA',
          'HOTEL',
          'ALOJAMENTO',
          'OUTRO'
        )
      ),

      CHECK (
        raio_metros > 0
      )
    );

    CREATE TABLE IF NOT EXISTS contextos_rastreador (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      formacao_id INTEGER NOT NULL,
      tipo_jornada TEXT NOT NULL DEFAULT 'NORMAL',
      local_inicio_id INTEGER,
      local_encerramento_id INTEGER,
      data_inicio TEXT NOT NULL,
      data_fim TEXT,
      horario_minimo TEXT,
      margem_encerramento_minutos INTEGER NOT NULL DEFAULT 15,
      observacao TEXT,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (formacao_id)
        REFERENCES formacoes_equipe(id)
        ON DELETE CASCADE,

      FOREIGN KEY (local_inicio_id)
        REFERENCES locais_referencia(id)
        ON DELETE SET NULL,

      FOREIGN KEY (local_encerramento_id)
        REFERENCES locais_referencia(id)
        ON DELETE SET NULL,

      CHECK (
        tipo_jornada IN (
          'NORMAL',
          'VIAGEM'
        )
      ),

      CHECK (
        data_fim IS NULL OR
        data_fim >= data_inicio
      ),

      CHECK (
        margem_encerramento_minutos >= 0
      )
    );

    CREATE TABLE IF NOT EXISTS eventos_khronos (
      id_posicao INTEGER PRIMARY KEY,
      veiculo_id INTEGER,
      id_unidade_rastreada INTEGER,
      id_rastreador_unidade INTEGER,
      placa TEXT NOT NULL,
      data_evento_utc TEXT NOT NULL,
      nome_evento TEXT,
      ignicao INTEGER,
      velocidade REAL,
      latitude REAL,
      longitude REAL,
      endereco TEXT,
      gps_valido INTEGER,
      dados_json TEXT,
      importado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (veiculo_id)
        REFERENCES veiculos(id)
        ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS unidades_khronos (
      id_unidade_rastreada INTEGER PRIMARY KEY,
      veiculo_id INTEGER,
      id_rastreador_unidade INTEGER,
      placa TEXT NOT NULL UNIQUE,
      nome TEXT,
      ativo INTEGER NOT NULL DEFAULT 1,
      ultima_posicao_em TEXT,
      sincronizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (veiculo_id)
        REFERENCES veiculos(id)
        ON DELETE SET NULL
    );

        CREATE TABLE IF NOT EXISTS sincronizacoes_khronos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,

      data_referencia TEXT NOT NULL,

      tipo TEXT NOT NULL DEFAULT 'MANUAL',

      status TEXT NOT NULL DEFAULT 'INICIADA',

      quantidade_unidades INTEGER NOT NULL DEFAULT 0,
      quantidade_sucessos INTEGER NOT NULL DEFAULT 0,
      quantidade_erros INTEGER NOT NULL DEFAULT 0,
      quantidade_paginas INTEGER NOT NULL DEFAULT 0,
      quantidade_eventos INTEGER NOT NULL DEFAULT 0,
      quantidade_inserida INTEGER NOT NULL DEFAULT 0,
      quantidade_atualizada INTEGER NOT NULL DEFAULT 0,
      quantidade_ignorada INTEGER NOT NULL DEFAULT 0,

      erro_geral TEXT,
      dados_json TEXT,

      iniciado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      finalizado_em TEXT,

      CHECK (
        tipo IN (
          'MANUAL',
          'AUTOMATICA'
        )
      ),

      CHECK (
        status IN (
          'INICIADA',
          'SUCESSO',
          'PARCIAL',
          'ERRO'
        )
      )
    );

    CREATE TABLE IF NOT EXISTS sugestoes_jornada_rastreador (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      formacao_id INTEGER NOT NULL,
      data TEXT NOT NULL,

      entrada_1 TEXT,
      saida_1 TEXT,
      entrada_2 TEXT,
      saida_2 TEXT,

      origem_entrada_1 TEXT,
      origem_saida_1 TEXT,
      origem_entrada_2 TEXT,
      origem_saida_2 TEXT,

      status TEXT NOT NULL DEFAULT 'PENDENTE',
      confianca INTEGER NOT NULL DEFAULT 0,
      motivo TEXT,
      dados_analise_json TEXT,

      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (formacao_id)
        REFERENCES formacoes_equipe(id)
        ON DELETE CASCADE,

      UNIQUE (
        formacao_id,
        data
      ),

      CHECK (
        status IN (
          'PENDENTE',
          'CONFIAVEL',
          'REVISAR',
          'SEM_DADOS',
          'CONFIRMADO'
        )
      ),

      CHECK (
        confianca BETWEEN 0 AND 100
      )
    );

    CREATE TABLE IF NOT EXISTS pendencias_ponto_controle (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      funcionario_id INTEGER NOT NULL,
      data_pendencia TEXT NOT NULL,
      tipo TEXT NOT NULL,
      batida_provavel_ausente TEXT,
      horarios_encontrados_json TEXT NOT NULL DEFAULT '[]',
      sugestao_rastreador_json TEXT,
      mensagem TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ABERTA',
      detectada_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      ultima_verificacao_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      resolvida_em TEXT,
      ignorada_em TEXT,
      observacao TEXT,

      FOREIGN KEY (funcionario_id)
        REFERENCES funcionarios(id)
        ON DELETE CASCADE,

      UNIQUE (
        funcionario_id,
        data_pendencia,
        tipo
      ),

      CHECK (
        tipo IN (
          'SEM_CARTAO',
          'BATIDAS_INCOMPLETAS'
        )
      ),

      CHECK (
        batida_provavel_ausente IS NULL
        OR batida_provavel_ausente IN (
          'ENTRADA_1',
          'SAIDA_1',
          'ENTRADA_2',
          'SAIDA_2',
          'INDETERMINADA'
        )
      ),

      CHECK (
        status IN (
          'ABERTA',
          'RESOLVIDA',
          'IGNORADA'
        )
      )
    );

    CREATE TABLE IF NOT EXISTS envios_notificacao_ponto (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pendencia_id INTEGER NOT NULL,
      tipo_envio TEXT NOT NULL,
      chave_execucao TEXT UNIQUE,
      remetente TEXT,
      destino TEXT,
      mensagem TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDENTE',
      erro TEXT,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      enviado_em TEXT,

      FOREIGN KEY (pendencia_id)
        REFERENCES pendencias_ponto_controle(id)
        ON DELETE CASCADE,

      CHECK (
        tipo_envio IN (
          'MANUAL',
          'AUTOMATICO'
        )
      ),

      CHECK (
        status IN (
          'PENDENTE',
          'ENVIADO',
          'ERRO',
          'CANCELADO'
        )
      )
    );

    CREATE INDEX IF NOT EXISTS
      indice_eventos_khronos_placa_data
    ON eventos_khronos (
      placa,
      data_evento_utc
    );

    CREATE INDEX IF NOT EXISTS
      indice_unidades_khronos_veiculo
    ON unidades_khronos (
      veiculo_id
    );

    CREATE INDEX IF NOT EXISTS
      indice_sincronizacoes_khronos_data
    ON sincronizacoes_khronos (
      data_referencia,
      iniciado_em
    );

    CREATE INDEX IF NOT EXISTS
      indice_contextos_rastreador_formacao_data
    ON contextos_rastreador (
      formacao_id,
      data_inicio,
      data_fim
    );

    CREATE INDEX IF NOT EXISTS
      indice_pendencias_ponto_status_data
    ON pendencias_ponto_controle (
      status,
      data_pendencia
    );

    CREATE INDEX IF NOT EXISTS
      indice_pendencias_ponto_funcionario
    ON pendencias_ponto_controle (
      funcionario_id,
      data_pendencia
    );

    CREATE INDEX IF NOT EXISTS
      indice_envios_notificacao_status
    ON envios_notificacao_ponto (
      status,
      criado_em
    );

    CREATE INDEX IF NOT EXISTS
  indice_ajustes_secullum_funcionario_competencia
ON ajustes_secullum (
  funcionario_id,
  competencia,
  data_marcacao
);

CREATE INDEX IF NOT EXISTS
  indice_ajustes_secullum_data
ON ajustes_secullum (
  data_marcacao,
  detectado_em
);

    INSERT OR IGNORE INTO locais_referencia (
      nome,
      tipo,
      endereco,
      latitude,
      longitude,
      raio_metros
    )
    SELECT
      'Base Operacional DEMO',
      'EMPRESA',
      'Rua do Exemplo, 100 — Vila Fictícia',
      0.01,
      -140.01,
      200
    WHERE NOT EXISTS (SELECT 1 FROM locais_referencia WHERE tipo = 'EMPRESA');

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'rastreador_margem_encerramento_minutos',
      '15'
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'rastreador_horario_segunda',
      '07:30'
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'rastreador_horario_minimo_viagem',
      '04:00'
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'rastreador_raio_padrao_metros',
      '200'
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'sincronizacao_khronos_automatica_ativa',
      '0'
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'sincronizacao_khronos_horario',
      '06:15'
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'sincronizacao_khronos_ultima_tentativa',
      ''
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'notificacao_ponto_automatica_ativa',
      '0'
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'notificacao_ponto_dia_semana',
      '5'
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'notificacao_ponto_horario',
      '16:00'
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'notificacao_ponto_remetente',
      ''
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'notificacao_ponto_destino',
      ''
    );

    INSERT OR IGNORE INTO configuracoes (
      chave,
      valor
    )
    VALUES (
      'notificacao_ponto_ultima_execucao',
      ''
    );
  `);

  // Uma única transição do fluxo operacional. Mantém rascunhos e históricos.
  if (!database.prepare("SELECT 1 FROM configuracoes WHERE chave = 'operacional_sem_aprovacao'").get()) {
    database.exec("BEGIN");
    try {
      database.exec(`
        INSERT INTO historico_formacoes_equipe (
          formacao_id, tipo, descricao, dados_anteriores_json, dados_novos_json
        )
        SELECT id, 'FLUXO_OPERACIONAL', 'Escalação transferida para o planejamento sem aprovação.',
          json_object('statusAprovacao', status_aprovacao),
          json_object('statusAprovacao', CASE WHEN status_aprovacao = 'REJEITADA' THEN 'RASCUNHO' ELSE 'LIBERADA' END)
        FROM formacoes_equipe
        WHERE situacao_execucao NOT IN ('CANCELADA', 'CONCLUIDA')
          AND status_aprovacao IN ('AGUARDANDO_APROVACAO', 'APROVADA', 'REJEITADA');
        UPDATE formacoes_equipe
        SET status_aprovacao = CASE WHEN status_aprovacao = 'REJEITADA' THEN 'RASCUNHO' ELSE 'LIBERADA' END,
          motivo_rejeicao = NULL, atualizado_em = CURRENT_TIMESTAMP
        WHERE situacao_execucao NOT IN ('CANCELADA', 'CONCLUIDA')
          AND status_aprovacao IN ('AGUARDANDO_APROVACAO', 'APROVADA', 'REJEITADA');
        INSERT INTO configuracoes (chave, valor) VALUES ('operacional_sem_aprovacao', '1');
      `);
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }

  // Migração aditiva: os registros antigos continuam como montagem, sem entregas retroativas.
  database.exec("BEGIN IMMEDIATE");
  try {
    const adicionar = (tabela: string, nome: string, definicao: string) => {
      if (!(database.prepare(`PRAGMA table_info(${tabela})`).all() as unknown as { name: string }[]).some(c => c.name === nome)) {
        database.exec(`ALTER TABLE ${tabela} ADD COLUMN ${nome} ${definicao}`);
      }
    };
    adicionar("obras_planejadas", "tipo_fluxo", "TEXT NOT NULL DEFAULT 'MONTAGEM_INSTALACAO' CHECK(tipo_fluxo IN ('ENTREGA_COM_MONTAGEM','ENTREGA_SEM_MONTAGEM','MONTAGEM_INSTALACAO'))");
    adicionar("obras_planejadas", "modalidade_entregas", "TEXT NOT NULL DEFAULT 'UNICA' CHECK(modalidade_entregas IN ('UNICA','PARCIAL'))");
    adicionar("obras_planejadas", "fluxo_gerenciado", "INTEGER NOT NULL DEFAULT 0 CHECK(fluxo_gerenciado IN (0,1))");
    adicionar("formacoes_equipe", "tipo_execucao", "TEXT NOT NULL DEFAULT 'MONTAGEM_INSTALACAO' CHECK(tipo_execucao IN ('ENTREGA','MONTAGEM_INSTALACAO'))");
    adicionar("formacoes_equipe", "modalidade_entrega", "TEXT NOT NULL DEFAULT 'PROPRIA'");
    adicionar("formacoes_equipe", "operador_entrega", "TEXT");
    adicionar("obras_formacao", "resultado_etapa", "TEXT CHECK(resultado_etapa IN ('NAO_REALIZADA','PARCIAL','COMPLETA'))");
    adicionar("obras_formacao", "material_entregue", "TEXT");
    adicionar("obras_formacao", "observacao_etapa", "TEXT");
    adicionar("obras_formacao", "entrega_origem_obra_id", "INTEGER REFERENCES obras_formacao(id)");
    database.exec(`CREATE TABLE IF NOT EXISTS exclusoes_operacionais (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      escopo TEXT NOT NULL,
      dados_json TEXT NOT NULL,
      responsavel TEXT NOT NULL,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ); CREATE INDEX IF NOT EXISTS indice_entrega_origem_obra ON obras_formacao(entrega_origem_obra_id);`);
    database.exec(`CREATE TABLE IF NOT EXISTS arquivos_pendencias_obras (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      obra_origem_id INTEGER NOT NULL,
      motivo TEXT NOT NULL,
      dados_json TEXT NOT NULL,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(obra_origem_id, motivo)
    );`);
    // Auditoria append-only de RH, junto das adições operacionais; sem reclassificar cartões antigos.
    database.exec(`CREATE TABLE IF NOT EXISTS decisoes_evidencias_contrato (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id),
      data TEXT NOT NULL,
      decisao TEXT NOT NULL CHECK(decisao IN ('CONFIRMAR_FORA_CONTRATO','MANTER_PENDENTE')),
      observacao TEXT NOT NULL,
      responsavel TEXT NOT NULL,
      revisao TEXT NOT NULL,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS indice_decisoes_evidencias_contrato
      ON decisoes_evidencias_contrato(funcionario_id, data, id);`);
    database.exec("COMMIT");
  } catch (error) { database.exec("ROLLBACK"); throw error; }

  database.exec(`CREATE TABLE IF NOT EXISTS contratos_funcionario (
    id INTEGER PRIMARY KEY AUTOINCREMENT, funcionario_id INTEGER NOT NULL REFERENCES funcionarios(id),
    admissao TEXT, desligamento TEXT, origem TEXT NOT NULL DEFAULT 'LEGADO',
    revisao_necessaria INTEGER NOT NULL DEFAULT 0, criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  INSERT INTO contratos_funcionario(funcionario_id,admissao,desligamento,revisao_necessaria)
    SELECT f.id,f.admissao,f.desligamento,CASE WHEN f.admissao IS NULL OR (f.ativo=0 AND f.desligamento IS NULL) THEN 1 ELSE 0 END FROM funcionarios f
    WHERE NOT EXISTS(SELECT 1 FROM contratos_funcionario c WHERE c.funcionario_id=f.id);
  CREATE TRIGGER IF NOT EXISTS contrato_novo_funcionario AFTER INSERT ON funcionarios BEGIN
    INSERT INTO contratos_funcionario(funcionario_id,admissao,desligamento,revisao_necessaria)
      VALUES(NEW.id,NEW.admissao,NEW.desligamento,NEW.admissao IS NULL);
  END;
  CREATE TRIGGER IF NOT EXISTS contrato_nova_admissao_exige_revisao BEFORE UPDATE OF admissao ON funcionarios
    WHEN OLD.desligamento IS NOT NULL AND NEW.admissao>OLD.desligamento
      AND NOT EXISTS(SELECT 1 FROM contratos_funcionario WHERE funcionario_id=OLD.id AND admissao IS NEW.admissao) BEGIN
    SELECT RAISE(ABORT,'Nova contratação identificada. Confira a identidade e registre a recontratação para preservar o vínculo anterior.');
  END;
  CREATE TRIGGER IF NOT EXISTS contrato_atualizado_funcionario AFTER UPDATE OF admissao,desligamento ON funcionarios
    WHEN OLD.admissao IS NOT NEW.admissao OR OLD.desligamento IS NOT NEW.desligamento BEGIN
    SELECT RAISE(ABORT,'Há vários vínculos. Confira a admissão no histórico antes de atualizar o contrato.')
      WHERE (SELECT COUNT(*) FROM contratos_funcionario WHERE funcionario_id=OLD.id)>1
        AND NOT EXISTS(SELECT 1 FROM contratos_funcionario WHERE funcionario_id=OLD.id AND admissao IS NEW.admissao);
    UPDATE contratos_funcionario SET admissao=NEW.admissao,desligamento=NEW.desligamento
      WHERE funcionario_id=NEW.id AND (admissao IS NEW.admissao OR (SELECT COUNT(*) FROM contratos_funcionario c WHERE c.funcionario_id=NEW.id)=1);
  END;`);
  database.exec(`CREATE TRIGGER IF NOT EXISTS contrato_sobreposicao_insert BEFORE INSERT ON contratos_funcionario BEGIN
    SELECT RAISE(ABORT,'Há sobreposição de vínculos. Revise os contratos antes de gravar.') WHERE EXISTS(
      SELECT 1 FROM contratos_funcionario c WHERE c.funcionario_id=NEW.funcionario_id
        AND COALESCE(c.admissao,'0001-01-01')<=COALESCE(NEW.desligamento,'9999-12-31')
        AND COALESCE(c.desligamento,'9999-12-31')>=COALESCE(NEW.admissao,'0001-01-01'));
  END;
  CREATE TRIGGER IF NOT EXISTS contrato_sobreposicao_update BEFORE UPDATE OF admissao,desligamento ON contratos_funcionario BEGIN
    SELECT RAISE(ABORT,'Há sobreposição de vínculos. Revise os contratos antes de gravar.') WHERE EXISTS(
      SELECT 1 FROM contratos_funcionario c WHERE c.funcionario_id=NEW.funcionario_id AND c.id<>OLD.id
        AND COALESCE(c.admissao,'0001-01-01')<=COALESCE(NEW.desligamento,'9999-12-31')
        AND COALESCE(c.desligamento,'9999-12-31')>=COALESCE(NEW.admissao,'0001-01-01'));
  END;`);
  const colunasJornada=database.prepare('PRAGMA table_info(jornadas_rastreador)').all();
  if(!colunasJornada.some(c=>c.name==='excecao_periodo'))database.exec('ALTER TABLE jornadas_rastreador ADD COLUMN excecao_periodo INTEGER NOT NULL DEFAULT 0');
  if(!colunasJornada.some(c=>c.name==='motivo_excecao'))database.exec('ALTER TABLE jornadas_rastreador ADD COLUMN motivo_excecao TEXT');
  database.exec(`CREATE TABLE IF NOT EXISTS cobertura_khronos(
    unidade_id INTEGER NOT NULL,data TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'PENDENTE',tentativas INTEGER NOT NULL DEFAULT 0,
    proxima_tentativa INTEGER NOT NULL DEFAULT 0,ultima_tentativa INTEGER,ultimo_sucesso INTEGER,erro TEXT,PRIMARY KEY(unidade_id,data));`);
  database.exec('BEGIN IMMEDIATE');
  try {
    if(versao<20261020){
      const anteriores=database.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name GLOB 'proteger_fechamento_*'").all();
      for(const trigger of anteriores)database.exec(`DROP TRIGGER "${String(trigger.name).replaceAll('"','""')}"`);
    }
    instalarProtecaoFechamentos(database);
    database.exec("PRAGMA user_version=20261020");
    database.exec('COMMIT');
  }catch(error){database.exec('ROLLBACK');throw error;}

  console.log(
    `Banco inicializado em: ${caminhoDoBanco}`
  );
}
