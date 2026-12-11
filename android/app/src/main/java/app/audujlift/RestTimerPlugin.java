package app.audujlift;

import android.Manifest;
import android.app.AlarmManager;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Pont entre le minuteur de repos de la page et celui d'Android (voir RestTimer) :
 * la page annonce le début et la fin d'un repos, Android l'affiche sur l'écran verrouillé et sonne à la fin.
 * Événement « change » : le repos a été prolongé ou passé depuis la notification ({ endAt, total } ; endAt 0 = terminé).
 */
@CapacitorPlugin(name = "RestTimer", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class RestTimerPlugin extends Plugin {

    private static RestTimerPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @Override
    protected void handleOnResume() {
        RestTimer.appVisible = true;
        RestTimer.clearDone(getContext());
    }

    @Override
    protected void handleOnPause() {
        RestTimer.appVisible = false;
    }

    @Override
    protected void handleOnDestroy() {
        RestTimer.appVisible = false;
        if (instance == this) instance = null;
    }

    /** Appelé par les boutons de la notification : prévient la page si elle est encore en mémoire. */
    static void notifyChange(long endAt, int total) {
        RestTimerPlugin p = instance;
        if (p != null) p.notifyListeners("change", state(endAt, total));
    }

    private static JSObject state(long endAt, int total) {
        JSObject o = new JSObject();
        o.put("endAt", endAt);
        o.put("total", total);
        return o;
    }

    @PluginMethod
    public void start(PluginCall call) {
        long endAt = call.getData().optLong("endAt", 0);
        int total = call.getData().optInt("total", 0);
        RestTimer.start(getContext(), endAt, total, call.getString("next"));
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        RestTimer.stop(getContext());
        call.resolve();
    }

    /** Repos en cours côté Android (il a pu être prolongé ou passé depuis la notification pendant que la page dormait). */
    @PluginMethod
    public void getState(PluginCall call) {
        long endAt = RestTimer.endAt(getContext());
        call.resolve(state(endAt > System.currentTimeMillis() ? endAt : 0, RestTimer.total(getContext())));
    }

    /** { notifications: les notifications d'AudujLift sont autorisées ; exactAlarms: la fin sonnera à la seconde près }. */
    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(status());
    }

    /** Demande l'autorisation d'afficher des notifications (Android 13+ ; accordée d'office avant). */
    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || RestTimer.notificationsAllowed(getContext())) {
            call.resolve(status());
            return;
        }
        requestPermissionForAlias("notifications", call, "permissionDone");
    }

    @PermissionCallback
    private void permissionDone(PluginCall call) {
        call.resolve(status());
    }

    /** Ouvre l'écran Android des notifications d'AudujLift (après un refus, la demande ne s'affiche plus). */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName())
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    /** Garde l'écran allumé (réglage « Écran toujours allumé en séance »), sans dépendre de la page web. */
    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity()
            .runOnUiThread(() -> {
                if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        call.resolve();
    }

    private JSObject status() {
        JSObject o = new JSObject();
        o.put("notifications", RestTimer.notificationsAllowed(getContext()));
        AlarmManager am = getContext().getSystemService(AlarmManager.class);
        o.put("exactAlarms", Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms());
        return o;
    }
}
