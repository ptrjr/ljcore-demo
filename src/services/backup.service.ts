import { mkdirSync,readdirSync,statSync,unlinkSync } from "node:fs";
import { join,basename } from "node:path";
import { database } from "../database/database.js";
import { snapshotSQLite,verificarSnapshot,copiarSnapshot } from "./snapshot-sqlite.service.js";

const pastaDeBackups=join(process.cwd(),'backups');
let temporizador:ReturnType<typeof setInterval>|undefined;
const configurar=(chave:string,valor:string)=>database.prepare(`INSERT INTO configuracoes(chave,valor) VALUES (?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_em=CURRENT_TIMESTAMP`).run(chave,valor);
function backupsValidos() {
  mkdirSync(pastaDeBackups,{recursive:true});
  return readdirSync(pastaDeBackups).filter(n=>n.startsWith('controle-ponto-') && n.endsWith('.db'))
    .filter(n=>{try{verificarSnapshot(join(pastaDeBackups,n));return true;}catch{return false;}})
    .sort((a,b)=>statSync(join(pastaDeBackups,b)).mtimeMs-statSync(join(pastaDeBackups,a)).mtimeMs);
}
function copiarExterno(caminho:string) {
  const destino=process.env.BACKUP_DESTINO_EXTERNO?.trim();
  if(destino)copiarSnapshot(caminho,join(destino,basename(caminho)));
}
export function estadoBackup() {
  const config=(chave:string)=>database.prepare('SELECT valor FROM configuracoes WHERE chave=?').get(chave)?.valor??null;
  return {ultimoSucesso:config('backup_ultimo_sucesso'),ultimoErro:config('backup_ultimo_erro'),
    destinoExternoConfigurado:Boolean(process.env.BACKUP_DESTINO_EXTERNO?.trim()),ultimoArquivo:config('backup_ultimo_arquivo')};
}
export function criarBackupDoBanco():string {
  let caminho:string|undefined;
  try {
    caminho=snapshotSQLite(database);
    configurar('backup_ultimo_arquivo',basename(caminho));
    copiarExterno(caminho);
    configurar('backup_ultimo_sucesso',new Date().toISOString());configurar('backup_ultimo_erro','');
    for(const antigo of backupsValidos().slice(30))if(!antigo.includes('pre-migracao'))unlinkSync(join(pastaDeBackups,antigo));
    return caminho;
  }catch(error){
    const mensagem=caminho?'Backup local preservado, mas a cópia externa falhou. Confira o destino e tente novamente.':'O backup falhou. Confira espaço e acesso à pasta de backups.';
    configurar('backup_ultimo_erro',mensagem);throw new Error(mensagem,{cause:error});
  }
}
export function verificarBackupAutomatico():void {
  try {
    const recente=backupsValidos()[0];
    if(recente && Date.now()-statSync(join(pastaDeBackups,recente)).mtimeMs<86400000 && !estadoBackup().ultimoErro)return;
    criarBackupDoBanco();
  }catch(error){console.error(error instanceof Error?error.message:'Falha no backup automático.');}
}
export function iniciarBackupAutomatico():void {
  if(temporizador)return;verificarBackupAutomatico();
  temporizador=setInterval(verificarBackupAutomatico,3600000);temporizador.unref();
}
export function pararBackupAutomatico(){if(temporizador)clearInterval(temporizador);temporizador=undefined;}
