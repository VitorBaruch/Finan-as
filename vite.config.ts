import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Carimba a versão do build no service worker.
 *
 * public/sw.js traz o marcador __VERSAO_BUILD__; aqui ele vira um
 * hash dos nomes dos arquivos gerados (que já carregam hash do
 * conteúdo). Todo deploy com código novo muda os bytes do sw.js,
 * então o navegador percebe a versão nova, troca o cache
 * versionado e a tela nova aparece — sem depender de alguém
 * lembrar de subir um número manual no nome do cache.
 */
function carimbarVersaoServiceWorker(): Plugin {
  let versao = 'dev'
  let pastaSaida = 'dist'
  return {
    name: 'carimbar-versao-sw',
    apply: 'build',
    configResolved(config) {
      pastaSaida = join(config.root, config.build.outDir)
    },
    generateBundle(_opcoes, bundle) {
      const nomes = Object.keys(bundle).sort().join('\n')
      versao = createHash('sha256').update(nomes).digest('hex').slice(0, 12)
    },
    closeBundle() {
      // Roda depois da cópia de public/, então sobrescreve o sw.js
      // copiado com a versão carimbada.
      const origem = readFileSync(join(process.cwd(), 'public/sw.js'), 'utf8')
      writeFileSync(join(pastaSaida, 'sw.js'), origem.replaceAll('__VERSAO_BUILD__', versao))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), carimbarVersaoServiceWorker()],
  build: {
    // Rotas já são lazy (App.tsx); aqui só separamos as bibliotecas pesadas do
    // código do app para o cache do navegador reaproveitar entre deploys.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (/[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) return 'vendor-react'
          if (/[\\/]node_modules[\\/](dexie|dexie-react-hooks)[\\/]/.test(id)) return 'vendor-dexie'
          if (id.includes('@supabase')) return 'vendor-supabase'
          return undefined
        },
      },
    },
  },
})
