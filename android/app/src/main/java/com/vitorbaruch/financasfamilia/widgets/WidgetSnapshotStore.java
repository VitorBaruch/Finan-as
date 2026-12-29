package com.vitorbaruch.financasfamilia.widgets;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Leitura/gravação do snapshot mínimo dos widgets.
 *
 * O JSON chega já filtrado por privacidade do domínio TypeScript; aqui
 * há uma segunda barreira defensiva: versão conhecida, tamanho máximo,
 * deep link da lista fechada, nenhum marcador de privacidade e, fora do
 * modo completo, itens/valores são ignorados na renderização. No modo
 * oculto o texto é substituído mesmo se o arquivo for adulterado.
 *
 * Fica em SharedPreferences privadas do app (MODE_PRIVATE), fora de
 * backup (allowBackup=false no manifesto) e sem nenhum segredo.
 */
public final class WidgetSnapshotStore {

    public static final String PREFS = "financas_familia_widgets";
    private static final String CHAVE_JSON = "snapshot_json";
    private static final String CHAVE_PRIVACIDADE = "privacidade";
    public static final int TAMANHO_MAXIMO = 65_536;
    public static final int VERSAO_SUPORTADA = 1;

    public static final class Dados {
        public String titulo = "";
        public String principal = "Abra o app";
        public String secundario = "Toque para atualizar o resumo";
        public String rodape = "Sem resumo ainda";
        public String deepLink;
        public String privacidade = "discreto";
        public boolean provisorio = false;
        public boolean temSnapshot = false;
        public int percentual = -1;
        public String atualizadoEm = null;
        public final List<String> itens = new ArrayList<>();
    }

    private WidgetSnapshotStore() {
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static String privacidadeSalva(Context context) {
        String valor = prefs(context).getString(CHAVE_PRIVACIDADE, "discreto");
        return normalizarPrivacidade(valor);
    }

    public static String normalizarPrivacidade(String valor) {
        if ("completo".equals(valor) || "oculto".equals(valor)) return valor;
        return "discreto";
    }

    /** Valida e grava; devolve false sem gravar nada se algo estiver fora do contrato. */
    public static boolean salvar(Context context, String snapshotJson, String privacidade) {
        JSONObject snapshot = validar(snapshotJson);
        if (snapshot == null) return false;
        String privacidadeSnapshot = normalizarPrivacidade(snapshot.optString("privacidade", "discreto"));
        if (!privacidadeSnapshot.equals(normalizarPrivacidade(privacidade))) return false;
        prefs(context).edit()
                .putString(CHAVE_JSON, snapshotJson)
                .putString(CHAVE_PRIVACIDADE, privacidadeSnapshot)
                .apply();
        return true;
    }

    public static void limpar(Context context) {
        prefs(context).edit().remove(CHAVE_JSON).apply();
    }

    public static JSONObject validar(String snapshotJson) {
        if (snapshotJson == null || snapshotJson.length() > TAMANHO_MAXIMO) return null;
        // Marcadores que nunca podem atravessar para o widget.
        if (snapshotJson.contains("\"privadoDe\"")
                || snapshotJson.contains("\"contaPrivada\"")
                || snapshotJson.contains("\"titularOculto\"")) {
            return null;
        }
        try {
            JSONObject snapshot = new JSONObject(snapshotJson);
            if (snapshot.optInt("versao", -1) != VERSAO_SUPORTADA) return null;
            String privacidade = snapshot.optString("privacidade", "");
            if (!privacidade.equals("completo")
                    && !privacidade.equals("discreto")
                    && !privacidade.equals("oculto")) {
                return null;
            }
            JSONObject widgets = snapshot.optJSONObject("widgets");
            if (widgets == null) return null;
            for (WidgetRegistro.Definicao definicao : WidgetRegistro.DEFINICOES) {
                JSONObject widget = widgets.optJSONObject(definicao.id);
                if (widget == null) return null;
                if (!WidgetRegistro.DEEP_LINKS_PERMITIDOS.contains(widget.optString("deepLink", ""))) {
                    return null;
                }
                if (!"completo".equals(privacidade)) {
                    JSONArray itens = widget.optJSONArray("itens");
                    if (itens != null && itens.length() > 0) return null;
                    if (!widget.isNull("valorCentavos")) return null;
                }
            }
            return snapshot;
        } catch (Exception e) {
            return null;
        }
    }

    private static String texto(JSONObject obj, String chave, String padrao, int max) {
        String valor = obj.optString(chave, padrao);
        if (valor == null || valor.trim().isEmpty()) valor = padrao;
        valor = valor.replaceAll("[\\u0000-\\u001f\\u007f]", " ").trim();
        return valor.length() > max ? valor.substring(0, max) : valor;
    }

    /** Dados prontos para renderizar um widget (com as barreiras aplicadas). */
    public static Dados ler(Context context, String widgetId) {
        WidgetRegistro.Definicao definicao = WidgetRegistro.porId(widgetId);
        Dados dados = new Dados();
        dados.deepLink = definicao != null ? definicao.deepLink : "financasfamilia://abrir/hoje";
        dados.privacidade = privacidadeSalva(context);
        String json = prefs(context).getString(CHAVE_JSON, null);
        JSONObject snapshot = validar(json);
        if (snapshot == null) {
            if ("acoesRapidas".equals(widgetId)) {
                dados.principal = "Lançar agora";
                dados.secundario = "Voz, foto, boleto ou ponto";
                dados.rodape = "Toque em uma ação";
            }
            return dados;
        }
        dados.temSnapshot = true;
        dados.privacidade = normalizarPrivacidade(snapshot.optString("privacidade", "discreto"));
        JSONObject widget = snapshot.optJSONObject("widgets").optJSONObject(widgetId);
        if (widget == null) return dados;

        if ("oculto".equals(dados.privacidade)) {
            dados.titulo = texto(widget, "titulo", "", 40);
            dados.principal = "Oculto";
            dados.secundario = "Toque para abrir com segurança";
            dados.rodape = "Toque para abrir";
            dados.percentual = -1;
            dados.provisorio = false;
            return dados;
        }

        dados.titulo = texto(widget, "titulo", "", 40);
        dados.principal = texto(widget, "principal", "Sem resumo ainda", 80);
        dados.secundario = texto(widget, "secundario", "Abra o app para atualizar", 120);
        dados.rodape = texto(widget, "rodape", "Sem carimbo de atualização", 120);
        String deepLink = widget.optString("deepLink", dados.deepLink);
        if (WidgetRegistro.DEEP_LINKS_PERMITIDOS.contains(deepLink)) dados.deepLink = deepLink;
        dados.provisorio = widget.optBoolean("provisorio", false);
        if (!widget.isNull("percentual")) {
            int percentual = widget.optInt("percentual", -1);
            dados.percentual = percentual < 0 ? -1 : Math.min(100, percentual);
        }
        if (!widget.isNull("atualizadoEm")) {
            dados.atualizadoEm = widget.optString("atualizadoEm", null);
            if (dados.atualizadoEm != null && estaVelho(dados.atualizadoEm)) {
                dados.rodape = dados.rodape + " · pode estar desatualizado";
            }
        }
        if ("completo".equals(dados.privacidade)) {
            JSONArray itens = widget.optJSONArray("itens");
            if (itens != null) {
                for (int i = 0; i < Math.min(3, itens.length()); i++) {
                    JSONObject item = itens.optJSONObject(i);
                    if (item == null) continue;
                    String rotulo = texto(item, "rotulo", "Item", 48);
                    StringBuilder linha = new StringBuilder("• ").append(rotulo);
                    if (!item.isNull("valorCentavos")) {
                        linha.append(" — ").append(formatarCentavos(item.optLong("valorCentavos", 0)));
                    }
                    String data = item.isNull("data") ? null : item.optString("data", null);
                    if (data != null && !data.isEmpty()) linha.append(" (").append(data).append(")");
                    dados.itens.add(linha.toString());
                }
            }
        }
        return dados;
    }

    /** Carimbo com mais de 48h: o widget avisa em vez de fingir tempo real. */
    private static boolean estaVelho(String atualizadoEmIso) {
        try {
            Instant quando = Instant.parse(atualizadoEmIso);
            return Instant.now().toEpochMilli() - quando.toEpochMilli() > 48L * 60 * 60 * 1000;
        } catch (Exception e) {
            return false;
        }
    }

    static String formatarCentavos(long centavos) {
        long absoluto = Math.abs(centavos);
        String reais = String.format(java.util.Locale.forLanguageTag("pt-BR"), "%,d", absoluto / 100);
        String cent = String.format(java.util.Locale.ROOT, "%02d", absoluto % 100);
        return (centavos < 0 ? "-R$ " : "R$ ") + reais + "," + cent;
    }
}
