package com.vitorbaruch.financasfamilia.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;

import com.vitorbaruch.financasfamilia.R;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * Registro único dos 12 widgets: id do snapshot, provider, tema e
 * deep link permitido. Plugin, tile e broadcast leem daqui para não
 * divergirem do contrato em src/domain/widgetsSnapshot.ts.
 */
public final class WidgetRegistro {

    public static final String ACTION_ATUALIZAR =
            "com.vitorbaruch.financasfamilia.widgets.ATUALIZAR";

    public static final class Definicao {
        public final String id;
        public final Class<? extends AppWidgetProvider> provider;
        public final int fundo;
        public final int corDestaque;
        public final String deepLink;

        Definicao(String id, Class<? extends AppWidgetProvider> provider,
                  int fundo, int corDestaque, String deepLink) {
            this.id = id;
            this.provider = provider;
            this.fundo = fundo;
            this.corDestaque = corDestaque;
            this.deepLink = deepLink;
        }
    }

    private static final int VIOLETA = 0xFFC4B5FD;
    private static final int ROSA = 0xFFFDA4AF;
    private static final int LIMA = 0xFFBEF264;
    private static final int MAGENTA = 0xFFF0ABFC;

    public static final Definicao[] DEFINICOES = {
            new Definicao("livreHoje", LivreHojeWidgetProvider.class,
                    R.drawable.bg_widget_violeta, VIOLETA, "financasfamilia://abrir/hoje"),
            new Definicao("contasMes", ContasMesWidgetProvider.class,
                    R.drawable.bg_widget_rosa, ROSA, "financasfamilia://abrir/vencimentos"),
            new Definicao("proximaFatura", ProximaFaturaWidgetProvider.class,
                    R.drawable.bg_widget_violeta, VIOLETA, "financasfamilia://abrir/cartoes"),
            new Definicao("assinaturas", AssinaturasWidgetProvider.class,
                    R.drawable.bg_widget_lima, LIMA, "financasfamilia://abrir/assinaturas"),
            new Definicao("acoesRapidas", AcoesRapidasWidgetProvider.class,
                    R.drawable.bg_widget_escuro, MAGENTA, "financasfamilia://abrir/acoes"),
            new Definicao("casalFamilia", CasalFamiliaWidgetProvider.class,
                    R.drawable.bg_widget_rosa, ROSA, "financasfamilia://abrir/casal-e-familia"),
            new Definicao("folego", FolegoWidgetProvider.class,
                    R.drawable.bg_widget_violeta, VIOLETA, "financasfamilia://abrir/folego"),
            new Definicao("meta", MetaWidgetProvider.class,
                    R.drawable.bg_widget_rosa, ROSA, "financasfamilia://abrir/metas"),
            new Definicao("meuTrabalho", MeuTrabalhoWidgetProvider.class,
                    R.drawable.bg_widget_lima, LIMA, "financasfamilia://abrir/meu-trabalho"),
            new Definicao("orcamento", OrcamentoWidgetProvider.class,
                    R.drawable.bg_widget_lima, LIMA, "financasfamilia://abrir/orcamento"),
            new Definicao("movimentoHoje", MovimentoHojeWidgetProvider.class,
                    R.drawable.bg_widget_rosa, ROSA, "financasfamilia://abrir/lancamentos"),
            new Definicao("possoComprar", PossoComprarWidgetProvider.class,
                    R.drawable.bg_widget_violeta, VIOLETA, "financasfamilia://abrir/posso-comprar"),
    };

    /** Deep links aceitos vindos do snapshot (widgets + ações rápidas). */
    public static final Set<String> DEEP_LINKS_PERMITIDOS = new HashSet<>(Arrays.asList(
            "financasfamilia://abrir/hoje",
            "financasfamilia://abrir/vencimentos",
            "financasfamilia://abrir/cartoes",
            "financasfamilia://abrir/assinaturas",
            "financasfamilia://abrir/acoes",
            "financasfamilia://abrir/acao/voz",
            "financasfamilia://abrir/acao/foto",
            "financasfamilia://abrir/acao/boleto",
            "financasfamilia://abrir/acao/ponto",
            "financasfamilia://abrir/casal-e-familia",
            "financasfamilia://abrir/folego",
            "financasfamilia://abrir/metas",
            "financasfamilia://abrir/meu-trabalho",
            "financasfamilia://abrir/orcamento",
            "financasfamilia://abrir/lancamentos",
            "financasfamilia://abrir/posso-comprar",
            "financasfamilia://abrir/configuracoes-widgets"
    ));

    private WidgetRegistro() {
    }

    public static Definicao porId(String id) {
        for (Definicao definicao : DEFINICOES) {
            if (definicao.id.equals(id)) return definicao;
        }
        return null;
    }

    /** Pede redesenho de todos os widgets instalados (broadcast explícito). */
    public static void atualizarTodos(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (Definicao definicao : DEFINICOES) {
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, definicao.provider));
            if (ids == null || ids.length == 0) continue;
            Intent intent = new Intent(context, definicao.provider);
            intent.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
            intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
            context.sendBroadcast(intent);
        }
    }
}
