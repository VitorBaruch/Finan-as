package com.vitorbaruch.financasfamilia.widgets;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;


/**
 * Plugin Capacitor "FinancasWidgets": grava o snapshot já filtrado por
 * privacidade, limpa, pede redesenho e informa quantos widgets estão
 * instalados. Nenhuma permissão nova; nenhum dado sai do aparelho.
 */
@CapacitorPlugin(name = "FinancasWidgets")
public class WidgetsPlugin extends Plugin {

    @PluginMethod
    public void atualizarSnapshot(PluginCall call) {
        String snapshotJson = call.getString("snapshotJson");
        String privacidade = call.getString("privacidade", "discreto");
        if (snapshotJson == null
                || !WidgetSnapshotStore.salvar(getContext(), snapshotJson, privacidade)) {
            call.reject("Snapshot de widgets fora do contrato (versão/privacidade/deep link)");
            return;
        }
        WidgetRegistro.atualizarTodos(getContext());
        call.resolve();
    }

    @PluginMethod
    public void limparSnapshot(PluginCall call) {
        WidgetSnapshotStore.limpar(getContext());
        WidgetRegistro.atualizarTodos(getContext());
        call.resolve();
    }

    @PluginMethod
    public void solicitarAtualizacao(PluginCall call) {
        WidgetRegistro.atualizarTodos(getContext());
        call.resolve();
    }

    @PluginMethod
    public void obterEstado(PluginCall call) {
        AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
        JSObject instalados = new JSObject();
        int total = 0;
        for (WidgetRegistro.Definicao definicao : WidgetRegistro.DEFINICOES) {
            int[] ids = manager.getAppWidgetIds(new ComponentName(getContext(), definicao.provider));
            int quantidade = ids == null ? 0 : ids.length;
            instalados.put(definicao.id, quantidade);
            total += quantidade;
        }
        WidgetSnapshotStore.Dados livre = WidgetSnapshotStore.ler(getContext(), "livreHoje");
        JSObject resultado = new JSObject();
        resultado.put("temSnapshot", livre.temSnapshot);
        resultado.put("privacidade", WidgetSnapshotStore.privacidadeSalva(getContext()));
        resultado.put("atualizadoEm",
                livre.atualizadoEm == null ? JSObject.NULL : livre.atualizadoEm);
        resultado.put("instalados", instalados);
        resultado.put("totalInstalados", total);
        call.resolve(resultado);
    }
}
