package com.vitorbaruch.financasfamilia;

import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Politica pura (sem Android) da leitura de notificacoes bancarias.
 *
 * A allowlist de bancos vive AQUI, no codigo nativo, e nao so na tela:
 * mesmo que o JavaScript (ou uma preferencia adulterada) tente marcar
 * outro aplicativo, o servico so captura pacote desta lista E marcado
 * pela pessoa (opt-in duplo). Mensageiros, SMS e e-mail ficam bloqueados
 * de forma absoluta, antes de qualquer leitura de conteudo.
 *
 * Espelho em src/nativo/notificacoesBanco.ts (BANCOS_SUPORTADOS e
 * PACOTES_CONVERSA_BLOQUEADOS): ao adicionar um banco, atualizar os dois.
 */
public final class BankNotificationPolicy {

    private BankNotificationPolicy() {
    }

    /** Bancos/fintechs brasileiros suportados — lista fechada. */
    public static final Set<String> ALLOWED_BANK_PACKAGES = Collections.unmodifiableSet(
            new HashSet<>(Arrays.asList(
                    "com.nu.production",          // Nubank
                    "com.itau",                   // Itau
                    "com.itau.pers",              // Itau Personnalite
                    "com.bradesco",               // Bradesco
                    "com.santander.app",          // Santander
                    "br.com.bb.android",          // Banco do Brasil
                    "br.com.intermedium",         // Banco Inter
                    "com.c6bank.app",             // C6 Bank
                    "br.com.gabba.Caixa",         // Caixa
                    "com.mercadopago.wallet",     // Mercado Pago
                    "com.picpay",                 // PicPay
                    "com.btg.pactual.digital.mobile", // BTG Pactual
                    "br.com.xp.carteira",         // XP
                    "br.com.sicredi.app",         // Sicredi
                    "br.com.sicoobnet",           // Sicoob
                    "br.com.neon",                // Neon
                    "br.com.uol.ps.myaccount"     // PagBank
            ))
    );

    /** Apps de conversa pessoal, SMS e e-mail — nunca lidos. */
    public static final Set<String> BLOCKED_PERSONAL_PACKAGES = Collections.unmodifiableSet(
            new HashSet<>(Arrays.asList(
                    "com.whatsapp",
                    "com.whatsapp.w4b",
                    "org.telegram.messenger",
                    "org.telegram.messenger.web",
                    "org.thoughtcrime.securesms",
                    "com.instagram.android",
                    "com.facebook.orca",
                    "com.facebook.mlite",
                    "com.discord",
                    "com.google.android.apps.messaging",
                    "com.samsung.android.messaging",
                    "com.android.mms",
                    "com.google.android.gm",
                    "com.microsoft.office.outlook",
                    "com.Slack",
                    "com.microsoft.teams",
                    "com.snapchat.android",
                    "com.zhiliaoapp.musically",
                    "com.twitter.android",
                    "com.viber.voip",
                    "jp.naver.line.android"
            ))
    );

    /**
     * Pendente nao confirmado expira em 7 dias: tempo de sobra para a
     * pessoa revisar (a conciliacao com o Pluggy olha ate 3 dias) sem
     * guardar texto de notificacao por tempo indeterminado no aparelho.
     */
    public static final long PENDING_TTL_MS = 7L * 24L * 60L * 60L * 1000L;

    /** Teto de pendentes guardados (os mais novos ficam). */
    public static final int MAX_PENDING = 50;

    /** So o necessario para extrair valor/contraparte na tela. */
    public static final int MAX_TITULO_CHARS = 120;
    public static final int MAX_TEXTO_CHARS = 240;

    /**
     * Pode capturar? Exige as tres coisas: opt-in ligado, pacote na
     * allowlist fixa do Java e pacote marcado pela pessoa.
     */
    public static boolean podeCapturar(String pacote, boolean optInLigado,
                                       Collection<String> marcadosPelaPessoa) {
        if (!optInLigado || pacote == null || pacote.isEmpty()) return false;
        if (BLOCKED_PERSONAL_PACKAGES.contains(pacote)) return false;
        if (!ALLOWED_BANK_PACKAGES.contains(pacote)) return false;
        return marcadosPelaPessoa != null && marcadosPelaPessoa.contains(pacote);
    }

    /** Filtra qualquer lista vinda da tela/preferencia para a allowlist fixa. */
    public static Set<String> sanitizarMarcados(Collection<String> pacotes) {
        Set<String> seguros = new HashSet<>();
        if (pacotes == null) return seguros;
        for (String pacote : pacotes) {
            if (pacote == null) continue;
            String limpo = pacote.trim();
            if (ALLOWED_BANK_PACKAGES.contains(limpo)
                    && !BLOCKED_PERSONAL_PACKAGES.contains(limpo)) {
                seguros.add(limpo);
            }
        }
        return seguros;
    }

    /**
     * Pendente vencido (ou com data impossivel, ex.: relogio muito a
     * frente) deve ser apagado na proxima leitura/escrita da lista.
     */
    public static boolean pendenteExpirado(long recebidoEmMs, long agoraMs) {
        if (recebidoEmMs <= 0L) return true;
        if (recebidoEmMs - agoraMs > 24L * 60L * 60L * 1000L) return true;
        return agoraMs - recebidoEmMs > PENDING_TTL_MS;
    }

    private static final Pattern CPF = Pattern.compile("\\b\\d{3}\\.\\d{3}\\.\\d{3}-\\d{2}\\b");
    private static final Pattern CNPJ = Pattern.compile("\\b\\d{2}\\.\\d{3}\\.\\d{3}/\\d{4}-\\d{2}\\b");
    private static final Pattern EMAIL = Pattern.compile("\\b[\\w.+-]+@[\\w-]+\\.[\\w.-]+\\b");
    private static final Pattern FINAL_CARTAO =
            Pattern.compile("(?i)\\bfinal\\s+\\d{4}\\b");
    /** Sequencia longa de digitos (conta, chave Pix numerica, telefone...). */
    private static final Pattern SEQUENCIA_DIGITOS =
            Pattern.compile("\\d[\\d .\\-]{6,}\\d");

    /**
     * Mascara o que nao e necessario para lancar: CPF/CNPJ, e-mail,
     * final do cartao e sequencias longas de digitos. O valor em R$
     * (com virgula decimal) e o nome da contraparte ficam, porque sao
     * o que a tela usa para sugerir o lancamento.
     */
    public static String mascararTexto(String texto) {
        if (texto == null) return "";
        String resultado = CPF.matcher(texto).replaceAll("•••");
        resultado = CNPJ.matcher(resultado).replaceAll("•••");
        resultado = EMAIL.matcher(resultado).replaceAll("•••");
        resultado = FINAL_CARTAO.matcher(resultado).replaceAll("final ••••");
        Matcher matcher = SEQUENCIA_DIGITOS.matcher(resultado);
        StringBuffer sb = new StringBuffer();
        while (matcher.find()) {
            String trecho = matcher.group();
            int digitos = 0;
            for (int i = 0; i < trecho.length(); i++) {
                if (Character.isDigit(trecho.charAt(i))) digitos++;
            }
            // Valor "1.234" de R$ 1.234,56 tem 4 digitos: fica.
            // Conta/telefone/chave tem 8+: mascara.
            matcher.appendReplacement(sb, digitos >= 8 ? "•••" : Matcher.quoteReplacement(trecho));
        }
        matcher.appendTail(sb);
        return sb.toString();
    }

    /** Mascara e corta no tamanho maximo guardado. */
    public static String prepararParaGuardar(String texto, int maxChars) {
        String limpo = mascararTexto(texto == null ? "" : texto.trim());
        return limpo.length() > maxChars ? limpo.substring(0, maxChars) : limpo;
    }
}
