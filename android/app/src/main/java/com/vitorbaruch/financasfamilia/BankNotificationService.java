package com.vitorbaruch.financasfamilia;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Collections;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Servico Android de leitura de notificacoes bancarias (opt-in estrito).
 *
 * Garantias de privacidade por desenho (politica em BankNotificationPolicy):
 * 1. Desligado por padrao (enabled = false).
 * 2. Allowlist fixa de bancos no Java: so captura pacote da lista E
 *    marcado pela pessoa. Nao basta a tela mandar outro pacote.
 * 3. Bloqueio fixo de apps de conversa pessoal, SMS e e-mail, conferido
 *    antes de ler qualquer conteudo.
 * 4. Ignora notificacoes sem valor monetario em Real (R$ ...) e o
 *    resumo de grupo (evita duplicar o aviso individual).
 * 5. Guarda no aparelho apenas titulo/texto truncados e mascarados
 *    (sem CPF/CNPJ, e-mail, final de cartao ou sequencia longa de
 *    digitos), no maximo MAX_PENDING itens, expirando em 7 dias.
 *    Nada vai para servidor; a pessoa confirma cada lancamento.
 */
public class BankNotificationService extends NotificationListenerService {

    public static final String PREFS_NAME = "financas_bank_notif_prefs";
    public static final String KEY_ENABLED = "enabled";
    public static final String KEY_ALLOWED_PACKAGES = "allowed_packages";
    public static final String KEY_PENDING_JSON = "pending_notifications";
    private static final long DEDUP_WINDOW_MS = 15_000L;

    /** Compatibilidade: a lista mora em BankNotificationPolicy. */
    public static final Set<String> BLOCKED_PERSONAL_PACKAGES =
            BankNotificationPolicy.BLOCKED_PERSONAL_PACKAGES;

    private static final Pattern BRL_AMOUNT_PATTERN =
            Pattern.compile("R\\$\\s*([0-9]{1,3}(?:\\.[0-9]{3})*,[0-9]{2}|[0-9]+,[0-9]{2})");

    // Assinatura de dedupe guardada como hash: o texto nao fica em memoria.
    private String lastSignatureHash = "";
    private long lastSignatureTime = 0L;

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        String pkg = sbn.getPackageName();
        if (pkg == null || pkg.isEmpty()) return;

        // Bloqueio absoluto de mensageiros pessoais antes de ler conteudo.
        if (BankNotificationPolicy.BLOCKED_PERSONAL_PACKAGES.contains(pkg)) return;

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean optIn = prefs.getBoolean(KEY_ENABLED, false);
        Set<String> marcados = prefs.getStringSet(KEY_ALLOWED_PACKAGES, Collections.emptySet());
        if (!BankNotificationPolicy.podeCapturar(pkg, optIn, marcados)) return;

        Notification notification = sbn.getNotification();
        if (notification == null || notification.extras == null) return;
        // Resumo de grupo repete os avisos individuais: nao capturar.
        if ((notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        Bundle extras = notification.extras;
        CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence textCs = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        if (textCs == null || textCs.length() == 0) {
            textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
        }

        String titulo = titleCs != null ? titleCs.toString().trim() : "";
        String texto = textCs != null ? textCs.toString().trim() : "";
        if (titulo.isEmpty() && texto.isEmpty()) return;

        // So captura notificacoes que contenham valor monetario em R$.
        String combinado = titulo + " " + texto;
        Matcher matcher = BRL_AMOUNT_PATTERN.matcher(combinado);
        if (!matcher.find()) return;

        long agora = System.currentTimeMillis();
        String assinaturaHash = hashAssinatura(pkg + "|" + titulo + "|" + texto);
        if (assinaturaHash.equals(lastSignatureHash)
                && (agora - lastSignatureTime) < DEDUP_WINDOW_MS) {
            return;
        }
        lastSignatureHash = assinaturaHash;
        lastSignatureTime = agora;

        try {
            JSONObject item = new JSONObject();
            item.put("id", UUID.randomUUID().toString());
            item.put("pacote", pkg);
            item.put("titulo", BankNotificationPolicy.prepararParaGuardar(
                    titulo, BankNotificationPolicy.MAX_TITULO_CHARS));
            item.put("texto", BankNotificationPolicy.prepararParaGuardar(
                    texto, BankNotificationPolicy.MAX_TEXTO_CHARS));
            item.put("recebidoEm", agora);

            salvarPendente(prefs, item, agora);
            BankNotificationPlugin.notifyCaptured(item);
        } catch (JSONException ignored) {
            // Falha ao serializar nao deve derrubar o servico.
        }
    }

    private static String hashAssinatura(String assinatura) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(assinatura.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(Character.forDigit((b >> 4) & 0xF, 16));
                sb.append(Character.forDigit(b & 0xF, 16));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException e) {
            return Integer.toHexString(assinatura.hashCode());
        }
    }

    private void salvarPendente(SharedPreferences prefs, JSONObject novoItem, long agora) {
        JSONArray lista = lerPendentes(prefs);
        JSONArray atualizada = new JSONArray();
        atualizada.put(novoItem);
        for (int i = 0; i < lista.length()
                && atualizada.length() < BankNotificationPolicy.MAX_PENDING; i++) {
            JSONObject existente = lista.optJSONObject(i);
            if (existente != null && pendenteValido(existente, agora)) {
                atualizada.put(existente);
            }
        }
        prefs.edit().putString(KEY_PENDING_JSON, atualizada.toString()).apply();
    }

    /** Pendente ainda pode ficar guardado? (prazo + pacote da allowlist) */
    static boolean pendenteValido(JSONObject item, long agora) {
        if (item == null) return false;
        String pacote = item.optString("pacote", "");
        if (!BankNotificationPolicy.ALLOWED_BANK_PACKAGES.contains(pacote)) return false;
        return !BankNotificationPolicy.pendenteExpirado(item.optLong("recebidoEm", 0L), agora);
    }

    public static JSONArray lerPendentes(SharedPreferences prefs) {
        String bruto = prefs.getString(KEY_PENDING_JSON, "[]");
        try {
            return new JSONArray(bruto != null ? bruto : "[]");
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /**
     * Le os pendentes ja expurgando vencidos e pacotes fora da allowlist
     * (ex.: gravados por versao antiga), e grava a lista limpa de volta.
     * Chamado ao listar e ao mudar a configuracao.
     */
    public static JSONArray lerPendentesLimpos(SharedPreferences prefs, long agora) {
        JSONArray lista = lerPendentes(prefs);
        JSONArray limpa = new JSONArray();
        for (int i = 0; i < lista.length()
                && limpa.length() < BankNotificationPolicy.MAX_PENDING; i++) {
            JSONObject item = lista.optJSONObject(i);
            if (pendenteValido(item, agora)) {
                limpa.put(item);
            }
        }
        if (limpa.length() != lista.length()) {
            prefs.edit().putString(KEY_PENDING_JSON, limpa.toString()).apply();
        }
        return limpa;
    }
}
