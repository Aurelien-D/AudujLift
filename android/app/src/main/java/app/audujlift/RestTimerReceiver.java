package app.audujlift;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Reçoit l'alarme de fin de repos et les boutons « +15 s » / « Passer » de la notification. */
public class RestTimerReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (RestTimer.ACTION_END.equals(action)) {
            RestTimer.finish(context);
        } else if (RestTimer.ACTION_ADD.equals(action)) {
            long endAt = RestTimer.addTime(context);
            RestTimerPlugin.notifyChange(endAt, RestTimer.total(context));
        } else if (RestTimer.ACTION_SKIP.equals(action)) {
            RestTimer.stop(context);
            RestTimerPlugin.notifyChange(0, 0);
        }
    }
}
