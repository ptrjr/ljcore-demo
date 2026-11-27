import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
export const modulo = nome => JSON.stringify(new URL(`../../dist/${nome}.js`,import.meta.url).href);
export function executar(cenario) {
  const pasta=mkdtempSync(join(tmpdir(),'ljcore-auditoria-sintetica-'));
  try {
    const resultado=spawnSync(process.execPath,['--input-type=module','-e',`
      import assert from 'node:assert/strict';
      globalThis.fetch=async()=>{throw Error('Rede externa proibida no teste');};
      const {database,inicializarBanco}=await import(${modulo('database/database')});
      process.env.BACKUP_DESTINO_EXTERNO='';
      inicializarBanco();
      ${cenario}
      database.close();
    `],{cwd:pasta,encoding:'utf8',timeout:60000});
    assert.equal(resultado.status,0,resultado.stderr||resultado.stdout);
  } finally {rmSync(pasta,{recursive:true,force:true});}
}
