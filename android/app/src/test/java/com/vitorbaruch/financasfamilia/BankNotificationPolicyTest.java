package com.vitorbaruch.financasfamilia;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/**
 * Politica da leitura de notificacoes bancarias: allowlist fixa no Java,
 * bloqueio de mensageiros, expiracao de pendentes e mascaramento.
 * Rodar: cd android && ./gradlew testDebugUnitTest
 */
public class BankNotificationPolicyTest {

    private static Set<String> conjunto(String... pacotes) {
        return new HashSet<>(Arrays.asList(pacotes));
    }

    @Test
    public void capturaSoBancoDaAllowlistMarcadoComOptIn() {
        assertTrue(BankNotificationPolicy.podeCapturar(
                "com.nu.production", true, conjunto("com.nu.production")));
        // Opt-in desligado: nada.
        assertFalse(BankNotificationPolicy.podeCapturar(
                "com.nu.production", false, conjunto("com.nu.production")));
        // Banco da lista mas nao marcado pela pessoa: nada.
        assertFalse(BankNotificationPolicy.podeCapturar(
                "com.nu.production", true, conjunto("com.itau")));
        assertFalse(BankNotificationPolicy.podeCapturar(
                "com.nu.production", true, Collections.emptySet()));
        assertFalse(BankNotificationPolicy.podeCapturar(
                "com.nu.production", true, null));
    }

    @Test
    public void pacoteForaDaAllowlistNuncaCapturaMesmoMarcado() {
        // A tela/preferencia nao consegue ampliar a lista.
        assertFalse(BankNotificationPolicy.podeCapturar(
                "com.exemplo.qualquer", true, conjunto("com.exemplo.qualquer")));
        assertFalse(BankNotificationPolicy.podeCapturar(
                "com.android.settings", true, conjunto("com.android.settings")));
    }

    @Test
    public void mensageirosBloqueadosMesmoSeMarcados() {
        for (String pacote : Arrays.asList(
                "com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger",
                "com.instagram.android", "com.google.android.apps.messaging",
                "com.google.android.gm", "com.microsoft.teams")) {
            assertFalse(pacote, BankNotificationPolicy.podeCapturar(
                    pacote, true, conjunto(pacote)));
            assertFalse(pacote,
                    BankNotificationPolicy.ALLOWED_BANK_PACKAGES.contains(pacote));
        }
    }

    @Test
    public void sanitizarMantemSoBancosDaAllowlist() {
        Set<String> seguros = BankNotificationPolicy.sanitizarMarcados(Arrays.asList(
                "com.nu.production", "com.whatsapp", "com.exemplo.qualquer",
                " com.itau ", "", null));
        assertEquals(conjunto("com.nu.production", "com.itau"), seguros);
        assertTrue(BankNotificationPolicy.sanitizarMarcados(null).isEmpty());
    }

    @Test
    public void pendenteExpiraEmSeteDias() {
        long agora = 1_800_000_000_000L;
        long dia = 24L * 60L * 60L * 1000L;
        assertFalse(BankNotificationPolicy.pendenteExpirado(agora, agora));
        assertFalse(BankNotificationPolicy.pendenteExpirado(agora - 6 * dia, agora));
        assertTrue(BankNotificationPolicy.pendenteExpirado(agora - 8 * dia, agora));
        // Data impossivel (zero ou relogio muito a frente) tambem sai.
        assertTrue(BankNotificationPolicy.pendenteExpirado(0L, agora));
        assertTrue(BankNotificationPolicy.pendenteExpirado(agora + 2 * dia, agora));
    }

    @Test
    public void mascaraDocumentoEmailCartaoESequenciaLonga() {
        String texto = "Pix de R$ 1.234,56 para MARIA, CPF 123.456.789-09, "
                + "cartao final 9876, conta 12345678901, maria@exemplo.com";
        String mascarado = BankNotificationPolicy.mascararTexto(texto);
        // Valor e contraparte ficam (sao o que a tela usa).
        assertTrue(mascarado.contains("R$ 1.234,56"));
        assertTrue(mascarado.contains("MARIA"));
        assertFalse(mascarado.contains("123.456.789-09"));
        assertFalse(mascarado.contains("9876"));
        assertFalse(mascarado.contains("12345678901"));
        assertFalse(mascarado.contains("maria@exemplo.com"));
    }

    @Test
    public void prepararParaGuardarTrunca() {
        String longo = new String(new char[500]).replace('\0', 'a');
        assertEquals(BankNotificationPolicy.MAX_TEXTO_CHARS,
                BankNotificationPolicy.prepararParaGuardar(
                        longo, BankNotificationPolicy.MAX_TEXTO_CHARS).length());
        assertEquals("", BankNotificationPolicy.prepararParaGuardar(null, 10));
    }
}
