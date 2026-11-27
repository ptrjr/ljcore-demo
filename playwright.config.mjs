import { defineConfig } from '@playwright/test';
export default defineConfig({
  globalTeardown:'./tests/helpers/encerrar-previa.mjs',
  testDir:'./tests/browser',fullyParallel:false,workers:1,timeout:30000,
  reporter:'list',use:{baseURL:'http://127.0.0.1:3207',trace:'retain-on-failure'},
  projects:[{name:'desktop',use:{browserName:'chromium',viewport:{width:1440,height:1000}}},
    {name:'celular',use:{browserName:'chromium',viewport:{width:390,height:844},isMobile:true,hasTouch:true}}],
  webServer:{command:'node tests/helpers/operacional-preview.mjs --porta=3207',url:'http://127.0.0.1:3207/equipes.html',reuseExistingServer:false,timeout:30000},
});
