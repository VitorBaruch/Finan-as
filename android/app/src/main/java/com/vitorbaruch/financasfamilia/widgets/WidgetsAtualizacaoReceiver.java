package com.vitorbaruch.financasfamilia.widgets;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Broadcast interno (exported=false) para pedir redesenho dos widgets
 * sem abrir o app — ex.: tile, lembrete local ou sincronização futura.
 * Só redesenha a partir do snapshot já gravado; não busca dado novo.
 */
public class WidgetsAtualizacaoReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && WidgetRegistro.ACTION_ATUALIZAR.equals(intent.getAction())) {
            WidgetRegistro.atualizarTodos(context);
        }
    }
}
