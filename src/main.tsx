import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { registrarServiceWorker } from './pwa/registrarSw'
import { ehNativo, iniciarNativo } from './nativo/capacitor'
import { instalarMonitoramento } from './infra/monitoramento'
import { LimiteErro } from './components/LimiteErro'

// No app instalável os arquivos já vão empacotados: service worker
// só atrapalharia a atualização pela loja. No PWA ele continua igual.
if (!ehNativo()) registrarServiceWorker()

// Diagnóstico local de erros, sanitizado e sem dado pessoal
// (src/infra/monitoramento.ts). Nada sai do aparelho por padrão.
instalarMonitoramento()

async function montar() {
  // Import dinâmico de propósito: no app nativo, o App (e o cliente
  // Supabase) só pode ser criado depois de hidratar a sessão cifrada
  // do Android Keystore em iniciarNativo(). Import estático criaria o
  // cliente antes da hidratação e a sessão salva não seria lida.
  const { default: App } = await import('./App.tsx')
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <LimiteErro>
        <App />
      </LimiteErro>
    </StrictMode>,
  )
}

// Nativo: splash + deep link + trava biométrica (se ativa) antes de
// mostrar qualquer dado. Web: monta na hora, como sempre.
if (ehNativo()) {
  iniciarNativo().finally(() => void montar())
} else {
  void montar()
}
