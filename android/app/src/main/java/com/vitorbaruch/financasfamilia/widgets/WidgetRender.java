package com.vitorbaruch.financasfamilia.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import com.vitorbaruch.financasfamilia.MainActivity;
import com.vitorbaruch.financasfamilia.R;

/**
 * Monta o RemoteViews de cada widget a partir do snapshot filtrado.
 * Layout responsivo pela largura/altura que o launcher informa:
 * pequeno (só o essencial), médio (padrão) e grande (com itens).
 */
public final class WidgetRender {

    private WidgetRender() {
    }

    public static void atualizar(Context context, AppWidgetManager manager,
                                 int appWidgetId, String widgetId) {
        WidgetRegistro.Definicao definicao = WidgetRegistro.porId(widgetId);
        if (definicao == null) return;
        WidgetSnapshotStore.Dados dados = WidgetSnapshotStore.ler(context, widgetId);
        Bundle opcoes = manager.getAppWidgetOptions(appWidgetId);
        int largura = opcoes != null ? opcoes.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) : 0;
        int altura = opcoes != null ? opcoes.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) : 0;

        boolean acoes = "acoesRapidas".equals(widgetId);
        int layout;
        if (acoes) {
            layout = largura > 0 && largura < 180 ? R.layout.widget_acoes_pequeno : R.layout.widget_acoes;
        } else if (largura > 0 && largura < 180) {
            layout = R.layout.widget_pequeno;
        } else if ((largura >= 250 && altura >= 180) || altura >= 250) {
            layout = R.layout.widget_grande;
        } else {
            layout = R.layout.widget_medio;
        }

        RemoteViews views = new RemoteViews(context.getPackageName(), layout);
        views.setInt(R.id.widget_raiz, "setBackgroundResource", definicao.fundo);
        views.setTextViewText(R.id.widget_titulo,
                dados.titulo.isEmpty() ? tituloPadrao(widgetId) : dados.titulo);
        views.setTextColor(R.id.widget_titulo, definicao.corDestaque);
        views.setTextViewText(R.id.widget_principal, dados.principal);
        views.setTextViewText(R.id.widget_secundario, dados.secundario);
        views.setTextViewText(R.id.widget_rodape, dados.rodape);

        views.setViewVisibility(R.id.widget_selo, dados.provisorio ? View.VISIBLE : View.GONE);
        if (dados.provisorio) views.setTextViewText(R.id.widget_selo, "provisório");

        if (dados.percentual >= 0) {
            views.setViewVisibility(R.id.widget_progresso, View.VISIBLE);
            views.setProgressBar(R.id.widget_progresso, 100, dados.percentual, false);
        } else {
            views.setViewVisibility(R.id.widget_progresso, View.GONE);
        }

        if (!acoes && layout == R.layout.widget_grande && !dados.itens.isEmpty()) {
            views.setViewVisibility(R.id.widget_itens, View.VISIBLE);
            views.setTextViewText(R.id.widget_itens, String.join("\n", dados.itens));
        } else if (!acoes) {
            views.setViewVisibility(R.id.widget_itens, View.GONE);
        }

        views.setOnClickPendingIntent(R.id.widget_raiz,
                abrirApp(context, dados.deepLink, appWidgetId * 10));
        if (acoes) {
            views.setOnClickPendingIntent(R.id.acao_voz,
                    abrirApp(context, "financasfamilia://abrir/acao/voz", appWidgetId * 10 + 1));
            views.setOnClickPendingIntent(R.id.acao_foto,
                    abrirApp(context, "financasfamilia://abrir/acao/foto", appWidgetId * 10 + 2));
            views.setOnClickPendingIntent(R.id.acao_boleto,
                    abrirApp(context, "financasfamilia://abrir/acao/boleto", appWidgetId * 10 + 3));
            views.setOnClickPendingIntent(R.id.acao_ponto,
                    abrirApp(context, "financasfamilia://abrir/acao/ponto", appWidgetId * 10 + 4));
        }

        manager.updateAppWidget(appWidgetId, views);
    }

    /** PendingIntent imutável para o deep link (o toque respeita a trava do app). */
    public static PendingIntent abrirApp(Context context, String deepLink, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse(deepLink));
        intent.addCategory(Intent.CATEGORY_DEFAULT);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        intent.putExtra("origem", "widget");
        return PendingIntent.getActivity(
                context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static String tituloPadrao(String widgetId) {
        switch (widgetId) {
            case "livreHoje": return "Livre hoje";
            case "contasMes": return "Contas do mês";
            case "proximaFatura": return "Próxima fatura";
            case "assinaturas": return "Assinaturas";
            case "acoesRapidas": return "Ações rápidas";
            case "casalFamilia": return "Casal e família";
            case "folego": return "Fôlego";
            case "meta": return "Meta";
            case "meuTrabalho": return "Meu trabalho";
            case "orcamento": return "Orçamento escolhido";
            case "movimentoHoje": return "Movimento de hoje";
            case "possoComprar": return "Posso comprar?";
            default: return "Finanças da Família";
        }
    }
}
