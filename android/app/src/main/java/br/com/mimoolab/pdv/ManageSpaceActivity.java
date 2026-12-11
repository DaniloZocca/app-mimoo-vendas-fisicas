package br.com.mimoolab.pdv;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

/**
 * "Gerenciar espaço" (passo 2.5, D-41). Com o android:manageSpaceActivity no manifest, o botão de
 * apagar em Configurações › Apps › Mimoo PDV › Armazenamento abre esta activity em vez de apagar
 * direto. Ela não tem tela: abre a MainActivity com o endereço mimoopdv://apagar-dados (o JS lê pelo
 * @capacitor/app e vai para a tela "Trocar de celular", que só apaga se nada se perder) e fecha.
 */
public class ManageSpaceActivity extends Activity {

    static final String MANAGE_SPACE_URL = "mimoopdv://apagar-dados";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent open = new Intent(this, MainActivity.class);
        open.setAction(Intent.ACTION_VIEW);
        open.setData(Uri.parse(MANAGE_SPACE_URL));
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        startActivity(open);
        finish();
    }
}
