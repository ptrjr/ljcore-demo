import { existsSync, openSync, closeSync, writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { DatabaseSync } from 'node:sqlite';

// Precisa acontecer ANTES de importar qualquer módulo que abra o banco.
process.env.LJCORE_MODO = 'DEMO';
const { bancoDemo, pastaDemo, validarPastaDemo } = await import('../dist/ambiente.js');
validarPastaDemo();
const lock = join(pastaDemo, 'servidor.lock');
if (existsSync(lock)) {
  const pid = Number(readFileSync(lock, 'utf8'));
  if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('Lock demo inválido. Confira se o demo está parado antes de removê-lo.');
  try { process.kill(pid, 0); throw new Error('O ambiente demo já está aberto. Encerre-o com Ctrl+C antes de iniciar ou recriar.'); }
  catch (error) { if (error.code !== 'ESRCH') throw error; }
  unlinkSync(lock);
}
const handle = openSync(lock, 'wx');
writeFileSync(handle, String(process.pid));
closeSync(handle);
process.on('exit', () => { if (existsSync(lock)) unlinkSync(lock); });
for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, () => process.exit(0));

// Um arquivo existente só pode ser usado/recriado se tiver nossa identificação.
if (existsSync(bancoDemo)) {
  const existente = new DatabaseSync(bancoDemo, { readOnly: true });
  try {
    const tabela = existente.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='demo_ambiente'").get();
    const identidade = tabela && existente.prepare("SELECT valor FROM demo_ambiente WHERE chave='identidade'").get()?.valor;
    if (identidade !== 'LJCORE_FICTICIO_V1' && identidade !== 'LJCORE_FICTICIO_V2') {
      throw new Error('Arquivo sem identificação demonstrativa. Recusado; nenhum dado foi alterado.');
    }
    if (identidade === 'LJCORE_FICTICIO_V1' && !process.argv.includes('--recriar')) {
      throw new Error('Banco demo de versão anterior. Use npm run demo:recriar para gerar os dados fictícios da versão de portfólio.');
    }
  } finally { existente.close(); }
}
if (process.argv.includes('--recriar')) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  let resposta;
  try { resposta = await rl.question('Apagar SOMENTE o SQLite fictício .demo/controle-ponto-demo.db? Digite RECRIAR DEMO para confirmar: '); }
  finally { rl.close(); }
  if (resposta !== 'RECRIAR DEMO') { console.log('Recriação cancelada; banco preservado.'); process.exit(0); }
  validarPastaDemo();
  // Alvos fixos e validados; nenhuma remoção recursiva e nenhum acesso a data/.
  for (const caminho of [bancoDemo, bancoDemo + '-wal', bancoDemo + '-shm']) if (existsSync(caminho)) unlinkSync(caminho);
}
const { database, inicializarBanco } = await import('../dist/database/database.js');
database.exec("CREATE TABLE IF NOT EXISTS demo_ambiente(chave TEXT PRIMARY KEY, valor TEXT NOT NULL)");
database.prepare("INSERT OR IGNORE INTO demo_ambiente VALUES ('identidade','LJCORE_FICTICIO_V2')").run();
inicializarBanco();
const { popularDemo } = await import('../dist/demo/semente.js');
popularDemo();
console.log(`DEMONSTRAÇÃO LOCAL — dados fictícios. SQLite: ${bancoDemo}`);
console.log('Integrações, notificações e backups externos desativados. Abra http://localhost:3000/equipes.html');
console.log('Período dos cenários:', database.prepare("SELECT valor FROM demo_ambiente WHERE chave='periodo'").get().valor);
if (process.argv.includes('--preparar')) database.close();
else await import('../dist/server.js');
