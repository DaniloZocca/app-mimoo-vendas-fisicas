package br.com.mimoolab.pdv;

import android.app.Activity;
import android.view.Window;
import android.view.WindowManager;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Manter a tela ligada em Vender (passo 1.12, D-34). Liga ou limpa a FLAG_KEEP_SCREEN_ON da janela,
 * sempre na thread de interface, e reaplica o último pedido quando o app volta do segundo plano.
 * Não pede permissão nenhuma (a flag vale só enquanto o app está na frente).
 */
@CapacitorPlugin(name = "KeepAwake")
public class KeepAwakePlugin extends Plugin {

    private volatile boolean keepOn = false;

    @PluginMethod
    public void setKeepOn(PluginCall call) {
        Boolean on = call.getBoolean("on");
        if (on == null) {
            call.reject("Informe on: true ou false");
            return;
        }
        keepOn = on;
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Tela indisponível");
            return;
        }
        activity.runOnUiThread(() -> {
            apply(activity);
            call.resolve();
        });
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> apply(activity));
        }
    }

    private void apply(Activity activity) {
        Window window = activity.getWindow();
        if (keepOn) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
    }
}
