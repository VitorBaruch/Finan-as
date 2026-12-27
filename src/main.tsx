import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { registrarServiceWorker } from './pwa/registrarSw'
import { ehNativo, iniciarNativo } from './nativo/capacitor'

// No app instalável os arquivos já vão empacotados: service worker
// só atrapalharia a atualização pela loja. No PWA ele continua igual.
if (!ehNativo()) registrarServiceWorker()

function montar() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

// Nativo: splash + deep link + trava biométrica (se ativa) antes de
// mostrar qualquer dado. Web: monta na hora, como sempre.
if (ehNativo()) {
  iniciarNativo().finally(montar)
} else {
  montar()
}
