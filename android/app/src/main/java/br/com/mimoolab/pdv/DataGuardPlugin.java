package br.com.mimoolab.pdv;

import android.app.ActivityManager;
import android.content.Context;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Apagar os dados deste celular (passo 2.5, D-41): o mesmo que o "Limpar armazenamento" do Android
 * (banco, preferências e arquivos do app), chamado pela tela "Trocar de celular" só depois que a regra
 * libera (nada pendente, sem feira aberta, fora do modo Banca e APAGAR digitado). O Android encerra o
 * processo em seguida, então a resposta pode nem chegar ao JS.
 */
@CapacitorPlugin(name = "DataGuard")
public class DataGuardPlugin extends Plugin {

    @PluginMethod
    public void clearAppData(PluginCall call) {
        ActivityManager manager =
            (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        if (manager == null || !manager.clearApplicationUserData()) {
            call.reject("O Android não apagou os dados");
            return;
        }
        call.resolve();
    }
}
