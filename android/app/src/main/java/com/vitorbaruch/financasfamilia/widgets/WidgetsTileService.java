package com.vitorbaruch.financasfamilia.widgets;

import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

import com.vitorbaruch.financasfamilia.R;

/**
 * Tile de Configurações Rápidas "Livre hoje".
 *
 * Privacidade: o subtítulo só mostra o texto do snapshot no modo
 * completo; em discreto/oculto mostra só o convite para abrir (o painel
 * pode ser visto por terceiros). Toque abre o app pelo deep link e
 * respeita a trava/biometria existente.
 */
public class WidgetsTileService extends TileService {

    @Override
    public void onStartListening() {
        super.onStartListening();
        atualizarTile();
    }

    @Override
    public void onTileAdded() {
        super.onTileAdded();
        atualizarTile();
    }

    private void atualizarTile() {
        Tile tile = getQsTile();
        if (tile == null) return;
        WidgetSnapshotStore.Dados dados = WidgetSnapshotStore.ler(this, "livreHoje");
        tile.setLabel(getString(R.string.widget_tile_rotulo));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.setSubtitle("completo".equals(dados.privacidade) && dados.temSnapshot
                    ? dados.principal
                    : getString(R.string.widget_tile_subtitulo));
        }
        tile.setIcon(Icon.createWithResource(this, R.drawable.ic_widget_tile));
        tile.setState(Tile.STATE_INACTIVE);
        tile.updateTile();
    }

    @Override
    public void onClick() {
        super.onClick();
        PendingIntent pendente = WidgetRender.abrirApp(
                this, "financasfamilia://abrir/hoje", 9_001);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startActivityAndCollapse(pendente);
        } else {
            Intent intent = new Intent(Intent.ACTION_VIEW,
                    android.net.Uri.parse("financasfamilia://abrir/hoje"));
            intent.setPackage(getPackageName());
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            // Versão antiga da API (deprecada no Android 14+, tratada acima).
            startActivityAndCollapse(intent);
        }
    }
}
