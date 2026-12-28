package app.audujlift;

import android.app.Activity;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;

/**
 * Autorisation Google Drive, limitée au dossier caché de l'appli. Aucun identifiant ici : Google reconnaît l'appli
 * à son nom de package et à sa signature, déclarés dans le projet Google de l'utilisateur.
 */
@CapacitorPlugin(name = "DriveAuth")
public class DriveAuthPlugin extends Plugin {

    private static final String SCOPE = "https://www.googleapis.com/auth/drive.appdata";

    private ActivityResultLauncher<IntentSenderRequest> consent;
    /** Appel en attente de la réponse à l'écran de Google */
    private PluginCall waiting;

    @Override
    public void load() {
        consent = bridge.registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::onConsent);
    }

    /** Jeton d'accès. `ask` : l'écran de Google peut s'ouvrir ; sinon, rejet « SIGN_IN » s'il faut l'accord de l'utilisateur. */
    @PluginMethod
    public void authorize(PluginCall call) {
        boolean ask = Boolean.TRUE.equals(call.getBoolean("ask", false));
        AuthorizationRequest request = AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope(SCOPE))).build();
        Identity.getAuthorizationClient(getActivity())
            .authorize(request)
            .addOnSuccessListener(result -> {
                if (!result.hasResolution()) {
                    succeed(call, result);
                } else if (!ask || result.getPendingIntent() == null) {
                    call.reject("Autorisation à donner", "SIGN_IN");
                } else {
                    if (waiting != null) waiting.reject("Remplacé par une nouvelle demande", "CANCELED");
                    waiting = call;
                    consent.launch(new IntentSenderRequest.Builder(result.getPendingIntent().getIntentSender()).build());
                }
            })
            .addOnFailureListener(e -> fail(call, e));
    }

    private void onConsent(ActivityResult result) {
        PluginCall call = waiting;
        waiting = null;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK && result.getData() == null) {
            call.reject("Autorisation annulée", "CANCELED");
            return;
        }
        try {
            succeed(call, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(result.getData()));
        } catch (ApiException e) {
            fail(call, e);
        }
    }

    private void succeed(PluginCall call, AuthorizationResult result) {
        if (result.getAccessToken() == null) call.reject("Google n'a pas donné l'accès", "CANCELED");
        else call.resolve(new JSObject().put("token", result.getAccessToken()));
    }

    private void fail(PluginCall call, Exception e) {
        int status = e instanceof ApiException ? ((ApiException) e).getStatusCode() : CommonStatusCodes.INTERNAL_ERROR;
        String code;
        switch (status) {
            case CommonStatusCodes.CANCELED:
                code = "CANCELED";
                break;
            case CommonStatusCodes.NETWORK_ERROR:
                code = "NETWORK";
                break;
            case CommonStatusCodes.DEVELOPER_ERROR:
                code = "SETUP";
                break;
            case CommonStatusCodes.SIGN_IN_REQUIRED:
                code = "SIGN_IN";
                break;
            default:
                code = "OTHER";
        }
        call.reject("Connexion à Google impossible (code " + status + ")", code, e);
    }

    /** Oublie un jeton refusé par Google, pour en obtenir un nouveau. */
    @PluginMethod
    public void forget(PluginCall call) {
        String token = call.getString("token");
        if (token == null) {
            call.resolve();
            return;
        }
        Identity.getAuthorizationClient(getActivity())
            .clearToken(ClearTokenRequest.builder().setToken(token).build())
            .addOnCompleteListener(done -> call.resolve());
    }
}
