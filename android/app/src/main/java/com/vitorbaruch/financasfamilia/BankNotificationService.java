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

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Servico Android de leitura de notificacoes bancarias (opt-in estrito).
 *
 * Garantias de privacidade por desenho:
 * 1. Desligado por padrao (enabled = false).
 * 2. So processa pacotes explicitamente marcados pelo usuario em allowed_packages.
 * 3. Bloqueio fixo (hardcoded) de apps de conversa pessoal, SMS e e-mail:
 *    mesmo que alguem tentasse incluir, nunca sao lidos.
 * 4. Ignora notificacoes sem valor monetario em Real (R$ ...).
 * 5. Nunca envia o texto bruto para servidor; grava apenas resumo local
 *    para o usuario revisar e categorizar no proprio aparelho.
 */
public class BankNotificationService extends NotificationListenerService {

    public static final String PREFS_NAME = "financas_bank_notif_prefs";
    public static final String KEY_ENABLED = "enabled";
    public static final String KEY_ALLOWED_PACKAGES = "allowed_packages";
    public static final String KEY_PENDING_JSON = "pending_notifications";
    private static final int MAX_PENDING = 50;
    private static final long DEDUP_WINDOW_MS = 15_000L;

    /** Apps de conversa pessoal, SMS e e-mail — bloqueados de forma absoluta. */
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

    private static final Pattern BRL_AMOUNT_PATTERN =
            Pattern.compile("R\\$\\s*([0-9]{1,3}(?:\\.[0-9]{3})*,[0-9]{2}|[0-9]+,[0-9]{2})");

    private String lastSignature = "";
    private long lastSignatureTime = 0L;

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        String pkg = sbn.getPackageName();
        if (pkg == null || pkg.isEmpty()) return;

        // Bloqueio absoluto de mensageiros pessoais antes de ler qualquer conteudo.
        if (BLOCKED_PERSONAL_PACKAGES.contains(pkg)) return;

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_ENABLED, false)) return;

        Set<String> allowed = prefs.getStringSet(KEY_ALLOWED_PACKAGES, Collections.emptySet());
        if (allowed == null || !allowed.contains(pkg)) return;

        Notification notification = sbn.getNotification();
        if (notification == null || notification.extras == null) return;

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
        String assinatura = pkg + "|" + titulo + "|" + texto;
        if (assinatura.equals(lastSignature) && (agora - lastSignatureTime) < DEDUP_WINDOW_MS) {
            return;
        }
        lastSignature = assinatura;
        lastSignatureTime = agora;

        try {
            JSONObject item = new JSONObject();
            item.put("id", UUID.randomUUID().toString());
            item.put("pacote", pkg);
            item.put("titulo", titulo.length() > 160 ? titulo.substring(0, 160) : titulo);
            item.put("texto", texto.length() > 300 ? texto.substring(0, 300) : texto);
            item.put("recebidoEm", agora);

            salvarPendente(prefs, item);
            BankNotificationPlugin.notifyCaptured(item);
        } catch (JSONException ignored) {
            // Falha ao serializar nao deve derrubar o servico.
        }
    }

    private void salvarPendente(SharedPreferences prefs, JSONObject novoItem) {
        JSONArray lista = lerPendentes(prefs);
        JSONArray atualizada = new JSONArray();
        atualizada.put(novoItem);
        for (int i = 0; i < lista.length() && atualizada.length() < MAX_PENDING; i++) {
            JSONObject existente = lista.optJSONObject(i);
            if (existente != null) {
                atualizada.put(existente);
            }
        }
        prefs.edit().putString(KEY_PENDING_JSON, atualizada.toString()).apply();
    }

    public static JSONArray lerPendentes(SharedPreferences prefs) {
        String bruto = prefs.getString(KEY_PENDING_JSON, "[]");
        try {
            return new JSONArray(bruto != null ? bruto : "[]");
        } catch (JSONException e) {
            return new JSONArray();
        }
    }
}
