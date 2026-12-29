package com.vitorbaruch.financasfamilia;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;

/**
 * Ponte Capacitor para o BankNotificationService.
 * Permite consultar/abrir a permissao explicita de acesso a notificacoes,
 * ligar/desligar o opt-in, escolher os bancos permitidos e consumir as
 * notificacoes bancarias capturadas localmente.
 *
 * A tela nao manda na lista: qualquer pacote fora da allowlist fixa do
 * Java (BankNotificationPolicy) e descartado aqui e no servico.
 * Desligar o opt-in apaga os pendentes; desmarcar um banco apaga os
 * pendentes dele. Pendente vencido (7 dias) e expurgado ao listar.
 */
@CapacitorPlugin(name = "BankNotificationListener")
public class BankNotificationPlugin extends Plugin {

    private static BankNotificationPlugin activeInstance;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    public static void notifyCaptured(JSONObject item) {
        BankNotificationPlugin instance = activeInstance;
        if (instance == null || item == null) return;
        try {
            JSObject payload = JSObject.fromJSONObject(item);
            instance.notifyListeners("bankNotificationReceived", payload);
        } catch (JSONException ignored) {
            // Ignora falha de conversao
        }
    }

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(BankNotificationService.PREFS_NAME, Context.MODE_PRIVATE);
    }

    private boolean hasNotificationAccess() {
        String enabledListeners = Settings.Secure.getString(
                getContext().getContentResolver(),
                "enabled_notification_listeners"
        );
        if (enabledListeners == null || enabledListeners.isEmpty()) return false;
        ComponentName cn = new ComponentName(getContext(), BankNotificationService.class);
        String flat = cn.flattenToString();
        String shortFlat = cn.flattenToShortString();
        return enabledListeners.contains(flat) || enabledListeners.contains(shortFlat);
    }

    @PluginMethod
    public void isPermissionGranted(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", hasNotificationAccess());
        call.resolve(result);
    }

    @PluginMethod
    public void openPermissionSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void getConfig(PluginCall call) {
        SharedPreferences prefs = getPrefs();
        boolean enabled = prefs.getBoolean(BankNotificationService.KEY_ENABLED, false);
        Set<String> marcados = prefs.getStringSet(
                BankNotificationService.KEY_ALLOWED_PACKAGES, Collections.emptySet());
        // Preferencia antiga/adulterada nao volta para a tela nem fica gravada.
        Set<String> seguros = BankNotificationPolicy.sanitizarMarcados(marcados);
        if (marcados == null || !seguros.equals(marcados)) {
            prefs.edit()
                    .putStringSet(BankNotificationService.KEY_ALLOWED_PACKAGES, seguros)
                    .apply();
        }
        JSArray packages = new JSArray();
        for (String pkg : seguros) {
            packages.put(pkg);
        }
        JSObject result = new JSObject();
        result.put("enabled", enabled);
        result.put("allowedPackages", packages);
        result.put("permissionGranted", hasNotificationAccess());
        call.resolve(result);
    }

    @PluginMethod
    public void setConfig(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", false);
        boolean optIn = Boolean.TRUE.equals(enabled);
        JSArray packages = call.getArray("allowedPackages");
        List<String> pedidos = new ArrayList<>();
        if (packages != null) {
            for (int i = 0; i < packages.length(); i++) {
                pedidos.add(packages.optString(i, ""));
            }
        }
        Set<String> seguros = BankNotificationPolicy.sanitizarMarcados(pedidos);

        SharedPreferences prefs = getPrefs();
        SharedPreferences.Editor editor = prefs.edit()
                .putBoolean(BankNotificationService.KEY_ENABLED, optIn)
                .putStringSet(BankNotificationService.KEY_ALLOWED_PACKAGES, seguros);
        if (!optIn) {
            // Revogar o opt-in apaga o que estava aguardando revisao.
            editor.putString(BankNotificationService.KEY_PENDING_JSON, "[]");
            editor.apply();
            call.resolve();
            return;
        }
        editor.apply();

        // Banco desmarcado: pendente dele nao fica guardado.
        long agora = System.currentTimeMillis();
        JSONArray lista = BankNotificationService.lerPendentesLimpos(prefs, agora);
        JSONArray restante = new JSONArray();
        for (int i = 0; i < lista.length(); i++) {
            JSONObject obj = lista.optJSONObject(i);
            if (obj != null && seguros.contains(obj.optString("pacote", ""))) {
                restante.put(obj);
            }
        }
        if (restante.length() != lista.length()) {
            prefs.edit()
                    .putString(BankNotificationService.KEY_PENDING_JSON, restante.toString())
                    .apply();
        }
        call.resolve();
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        // Lista ja expurgando vencidos e pacotes fora da allowlist.
        JSONArray lista = BankNotificationService.lerPendentesLimpos(
                getPrefs(), System.currentTimeMillis());
        JSArray items = new JSArray();
        for (int i = 0; i < lista.length(); i++) {
            JSONObject obj = lista.optJSONObject(i);
            if (obj != null) {
                items.put(obj);
            }
        }
        JSObject result = new JSObject();
        result.put("items", items);
        call.resolve(result);
    }

    @PluginMethod
    public void removePending(PluginCall call) {
        String id = call.getString("id", "");
        if (id == null || id.isEmpty()) {
            call.resolve();
            return;
        }
        SharedPreferences prefs = getPrefs();
        JSONArray lista = BankNotificationService.lerPendentesLimpos(
                prefs, System.currentTimeMillis());
        JSONArray restante = new JSONArray();
        for (int i = 0; i < lista.length(); i++) {
            JSONObject obj = lista.optJSONObject(i);
            if (obj != null && !id.equals(obj.optString("id"))) {
                restante.put(obj);
            }
        }
        prefs.edit().putString(BankNotificationService.KEY_PENDING_JSON, restante.toString()).apply();
        call.resolve();
    }

    @PluginMethod
    public void clearPending(PluginCall call) {
        getPrefs().edit().putString(BankNotificationService.KEY_PENDING_JSON, "[]").apply();
        call.resolve();
    }
}
