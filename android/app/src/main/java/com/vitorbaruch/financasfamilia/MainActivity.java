package com.vitorbaruch.financasfamilia;

import android.os.Build;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.vitorbaruch.financasfamilia.widgets.WidgetsPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(SecureStoragePlugin.class);
        registerPlugin(BankNotificationPlugin.class);
        registerPlugin(WidgetsPlugin.class);
        registerPlugin(CompartilhamentoPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Privacidade na tela de recentes (Android 13+): a miniatura do
        // app nao mostra saldos. Nao usa FLAG_SECURE de proposito, para
        // nao bloquear captura/compartilhamento legitimo da pessoa.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            setRecentsScreenshotEnabled(false);
        }
    }
}
