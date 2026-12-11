package br.com.mimoolab.pdv;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugins próprios do app registram antes do super.onCreate (Capacitor 8).
        registerPlugin(KeepAwakePlugin.class);
        registerPlugin(DataGuardPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
