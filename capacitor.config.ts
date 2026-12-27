import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Versão instalável (Android primeiro) do mesmo app web.
 * O PWA/Vercel continua igual: o Capacitor só empacota o `dist`
 * gerado pelo Vite dentro da WebView nativa.
 */
const config: CapacitorConfig = {
  appId: 'com.vitorbaruch.financasfamilia',
  appName: 'Finanças da Família',
  webDir: 'dist',
  backgroundColor: '#2a065e',
  server: {
    androidScheme: 'https',
    // Sem `url`: o app roda com os arquivos empacotados (offline-first
    // local), e só fala com Supabase/Pluggy pela rede quando logado.
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 900,
      launchAutoHide: false,
      backgroundColor: '#2a065e',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#2a065e',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_financas',
      iconColor: '#9333ea',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
}

export default config
