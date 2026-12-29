package com.vitorbaruch.financasfamilia;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Recebe "Compartilhar para o Financas da Familia" (ACTION_SEND /
 * ACTION_SEND_MULTIPLE): texto, link, imagem, PDF ou planilha.
 *
 * O conteudo fica guardado na pasta privada do app (cacheDir) ate a
 * pessoa confirmar ou descartar na previa (tela Entrada e semana).
 * Nada e lancado aqui: o plugin so entrega texto/metadados e, sob
 * demanda, os bytes do arquivo em base64 para a camada web.
 *
 * Exige APK novo para aparecer na folha de compartilhamento do
 * Android (intent filters no AndroidManifest). Nao validado em
 * aparelho nesta entrega: ver docs/compartilhar-para-o-app.md.
 */
@CapacitorPlugin(name = "FinancasCompartilhamento")
public class CompartilhamentoPlugin extends Plugin {

    private static final long TAMANHO_MAXIMO = 10L * 1024L * 1024L;
    private static final int MAX_ARQUIVOS = 5;
    private static final String PASTA = "compartilhado";

    private static class ArquivoPendente {
        String nome;
        String tipoMime;
        long tamanho;
        File arquivo; // null quando grande demais (so metadado, para avisar)
    }

    private JSObject conteudoPendente;
    private final List<ArquivoPendente> arquivosPendentes = new ArrayList<>();

    @Override
    public void load() {
        Intent intent = getActivity() != null ? getActivity().getIntent() : null;
        if (intent != null) capturar(intent, false);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (capturar(intent, true)) {
            notifyListeners("compartilhadoRecebido", new JSObject());
        }
    }

    /** Le o intent de compartilhamento. Devolve true se havia conteudo. */
    private boolean capturar(Intent intent, boolean substituir) {
        String acao = intent.getAction();
        if (!Intent.ACTION_SEND.equals(acao) && !Intent.ACTION_SEND_MULTIPLE.equals(acao)) {
            return false;
        }
        String titulo = textoExtra(intent, Intent.EXTRA_SUBJECT, 300);
        String texto = textoExtra(intent, Intent.EXTRA_TEXT, 20000);
        String url = "";
        // Alguns apps mandam o link dentro do EXTRA_TEXT; a camada web
        // classifica. EXTRA_HTML_TEXT nao e lido de proposito.
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(acao)) {
            Uri uri = uriExtra(intent);
            if (uri != null) uris.add(uri);
        } else {
            ArrayList<Uri> lista = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (lista != null) uris.addAll(lista);
        }
        if (titulo.isEmpty() && texto.isEmpty() && uris.isEmpty()) return false;

        if (substituir) limparArquivos();
        arquivosPendentes.clear();

        JSArray arquivosJson = new JSArray();
        int indice = 0;
        for (Uri uri : uris) {
            if (indice >= MAX_ARQUIVOS) break;
            ArquivoPendente pendente = copiarParaPastaPrivada(uri, indice);
            if (pendente == null) continue;
            arquivosPendentes.add(pendente);
            JSObject item = new JSObject();
            item.put("nome", pendente.nome);
            item.put("tipoMime", pendente.tipoMime);
            item.put("tamanho", pendente.tamanho);
            arquivosJson.put(item);
            indice++;
        }

        conteudoPendente = new JSObject();
        conteudoPendente.put("titulo", titulo);
        conteudoPendente.put("texto", texto);
        conteudoPendente.put("url", url);
        conteudoPendente.put("arquivos", arquivosJson);
        conteudoPendente.put("recebidoEm", agoraIso());
        return true;
    }

    private String textoExtra(Intent intent, String chave, int limite) {
        CharSequence valor = intent.getCharSequenceExtra(chave);
        if (valor == null) return "";
        String texto = valor.toString();
        return texto.length() > limite ? texto.substring(0, limite) : texto;
    }

    @SuppressWarnings("deprecation")
    private Uri uriExtra(Intent intent) {
        Object extra = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        return extra instanceof Uri ? (Uri) extra : null;
    }

    private ArquivoPendente copiarParaPastaPrivada(Uri uri, int indice) {
        try {
            String tipoMime = getContext().getContentResolver().getType(uri);
            String nome = nomeDoArquivo(uri);
            long tamanho = tamanhoDoArquivo(uri);
            ArquivoPendente pendente = new ArquivoPendente();
            pendente.nome = nome;
            pendente.tipoMime = tipoMime != null ? tipoMime : "";
            pendente.tamanho = tamanho;
            if (tamanho > TAMANHO_MAXIMO) {
                pendente.arquivo = null; // so metadado: a previa avisa
                return pendente;
            }
            File pasta = new File(getContext().getCacheDir(), PASTA);
            if (!pasta.exists() && !pasta.mkdirs()) return null;
            File destino = new File(pasta, "arquivo-" + indice);
            try (InputStream entrada = getContext().getContentResolver().openInputStream(uri);
                 FileOutputStream saida = new FileOutputStream(destino)) {
                if (entrada == null) return null;
                byte[] buffer = new byte[8192];
                long total = 0;
                int lidos;
                while ((lidos = entrada.read(buffer)) > 0) {
                    total += lidos;
                    if (total > TAMANHO_MAXIMO) {
                        saida.close();
                        destino.delete();
                        pendente.tamanho = total;
                        pendente.arquivo = null;
                        return pendente;
                    }
                    saida.write(buffer, 0, lidos);
                }
                pendente.tamanho = total;
            }
            pendente.arquivo = destino;
            return pendente;
        } catch (Exception e) {
            return null;
        }
    }

    private String nomeDoArquivo(Uri uri) {
        try (Cursor cursor = getContext().getContentResolver()
                .query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int coluna = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (coluna >= 0) {
                    String nome = cursor.getString(coluna);
                    if (nome != null && !nome.isEmpty()) {
                        return nome.length() > 200 ? nome.substring(0, 200) : nome;
                    }
                }
            }
        } catch (Exception ignored) {
            // nome generico abaixo
        }
        return "arquivo-compartilhado";
    }

    private long tamanhoDoArquivo(Uri uri) {
        try (Cursor cursor = getContext().getContentResolver()
                .query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int coluna = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (coluna >= 0 && !cursor.isNull(coluna)) return cursor.getLong(coluna);
            }
        } catch (Exception ignored) {
            // tamanho descoberto na copia
        }
        return 0;
    }

    private String agoraIso() {
        SimpleDateFormat formato = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
        formato.setTimeZone(TimeZone.getTimeZone("UTC"));
        return formato.format(new Date());
    }

    private void limparArquivos() {
        for (ArquivoPendente pendente : arquivosPendentes) {
            if (pendente.arquivo != null) pendente.arquivo.delete();
        }
        File pasta = new File(getContext().getCacheDir(), PASTA);
        File[] restantes = pasta.listFiles();
        if (restantes != null) {
            for (File arquivo : restantes) arquivo.delete();
        }
    }

    @PluginMethod
    public void obterPendente(PluginCall call) {
        JSObject resultado = new JSObject();
        resultado.put("pendente", conteudoPendente != null);
        if (conteudoPendente != null) resultado.put("conteudo", conteudoPendente);
        call.resolve(resultado);
    }

    @PluginMethod
    public void lerArquivo(PluginCall call) {
        Integer indice = call.getInt("indice");
        if (indice == null || indice < 0 || indice >= arquivosPendentes.size()) {
            call.reject("Arquivo compartilhado nao encontrado.");
            return;
        }
        ArquivoPendente pendente = arquivosPendentes.get(indice);
        JSObject resultado = new JSObject();
        resultado.put("nome", pendente.nome);
        resultado.put("tipoMime", pendente.tipoMime);
        if (pendente.arquivo == null || !pendente.arquivo.exists()) {
            resultado.put("base64", "");
            call.resolve(resultado);
            return;
        }
        try (FileInputStream entrada = new FileInputStream(pendente.arquivo);
             ByteArrayOutputStream saida = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int lidos;
            while ((lidos = entrada.read(buffer)) > 0) saida.write(buffer, 0, lidos);
            resultado.put("base64", Base64.encodeToString(saida.toByteArray(), Base64.NO_WRAP));
            call.resolve(resultado);
        } catch (Exception e) {
            call.reject("Nao foi possivel ler o arquivo compartilhado.");
        }
    }

    @PluginMethod
    public void limparPendente(PluginCall call) {
        limparArquivos();
        arquivosPendentes.clear();
        conteudoPendente = null;
        call.resolve();
    }
}
