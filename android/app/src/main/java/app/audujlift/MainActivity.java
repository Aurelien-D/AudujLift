package app.audujlift;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkInstallerPlugin.class);
        registerPlugin(RestTimerPlugin.class);
        registerPlugin(SecretsPlugin.class);
        registerPlugin(HealthPlugin.class);
        registerPlugin(DriveAuthPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        getOnBackPressedDispatcher()
            .addCallback(
                this,
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        goBack();
                    }
                }
            );
    }

    /** « Retour » : la page ferme sa fenêtre ou recule d'un écran (src/lib/back.ts) ; sur le premier écran, l'appli passe en arrière-plan. */
    private void goBack() {
        WebView page = getBridge() == null ? null : getBridge().getWebView();
        if (page == null) {
            moveTaskToBack(true);
            return;
        }
        page.evaluateJavascript("window.audujliftBack ? window.audujliftBack() : false", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }
}
