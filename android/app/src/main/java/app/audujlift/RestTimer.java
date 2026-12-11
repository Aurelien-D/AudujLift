package app.audujlift;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

/**
 * Minuteur de repos côté Android : il vit en dehors de la page web, donc il reste visible et sonne à l'heure
 * même écran verrouillé (la page, elle, est mise en pause par Android dès que l'écran s'éteint).
 *
 * - pendant le repos : une notification silencieuse avec un compte à rebours, visible sur l'écran verrouillé,
 *   avec les boutons « +15 s » et « Passer » ;
 * - à la fin : une alarme exacte déclenche la notification « Repos terminé » (son + vibration).
 *
 * L'état (heure de fin, durée, série suivante) est gardé dans les préférences : il survit à l'arrêt du processus.
 */
final class RestTimer {

    static final String ACTION_END = "app.audujlift.REST_END";
    static final String ACTION_ADD = "app.audujlift.REST_ADD";
    static final String ACTION_SKIP = "app.audujlift.REST_SKIP";

    private static final String CHANNEL_RUNNING = "rest_running";
    private static final String CHANNEL_DONE = "rest_done";
    private static final int ID_RUNNING = 4101;
    private static final int ID_DONE = 4102;
    private static final String PREFS = "rest_timer";
    private static final int ADD_SECONDS = 15;

    /** Vrai tant que l'appli est à l'écran : la page fait alors elle-même le bip et la vibration de fin. */
    static volatile boolean appVisible = false;

    private RestTimer() {}

    static boolean notificationsAllowed(Context ctx) {
        return NotificationManagerCompat.from(ctx).areNotificationsEnabled();
    }

    static long endAt(Context ctx) {
        return prefs(ctx).getLong("endAt", 0);
    }

    static int total(Context ctx) {
        return prefs(ctx).getInt("total", 0);
    }

    static void start(Context ctx, long endAt, int totalSeconds, String next) {
        prefs(ctx).edit().putLong("endAt", endAt).putInt("total", totalSeconds).putString("next", next).apply();
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        nm.cancel(ID_DONE);
        if (endAt <= System.currentTimeMillis()) {
            stop(ctx);
            return;
        }
        scheduleEnd(ctx, endAt);
        if (!notificationsAllowed(ctx)) return;
        ensureChannels(ctx);
        String text = next == null || next.isEmpty() ? "Repos en cours" : "Ensuite · " + next;
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_RUNNING)
            .setSmallIcon(R.drawable.ic_stat_rest)
            .setContentTitle("Repos")
            .setContentText(text)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(true)
            .setWhen(endAt)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setTimeoutAfter(Math.max(1000, endAt - System.currentTimeMillis()))
            .setContentIntent(openApp(ctx))
            .addAction(0, "+" + ADD_SECONDS + " s", broadcast(ctx, ACTION_ADD, 1))
            .addAction(0, "Passer", broadcast(ctx, ACTION_SKIP, 2));
        // Android 16+ : notification « en direct », mise en avant sur l'écran verrouillé et dans la barre d'état
        b.getExtras().putBoolean("android.requestPromotedOngoing", true); // Notification.EXTRA_REQUEST_PROMOTED_ONGOING
        notify(nm, ID_RUNNING, b);
    }

    static void stop(Context ctx) {
        prefs(ctx).edit().clear().apply();
        alarms(ctx).cancel(broadcast(ctx, ACTION_END, 0));
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        nm.cancel(ID_RUNNING);
        nm.cancel(ID_DONE);
    }

    /** Bouton « +15 s » de la notification. Renvoie la nouvelle heure de fin (0 si aucun repos en cours). */
    static long addTime(Context ctx) {
        long endAt = endAt(ctx);
        if (endAt <= System.currentTimeMillis()) return 0;
        SharedPreferences p = prefs(ctx);
        long newEnd = endAt + ADD_SECONDS * 1000L;
        start(ctx, newEnd, p.getInt("total", 0) + ADD_SECONDS, p.getString("next", null));
        return newEnd;
    }

    /** Fin du repos (alarme) : la notification de fin sonne et vibre, sauf si l'appli est à l'écran. */
    static void finish(Context ctx) {
        SharedPreferences p = prefs(ctx);
        // Alarme d'un repos déjà remplacé, prolongé ou passé : rien à annoncer
        if (p.getLong("endAt", 0) == 0 || p.getLong("endAt", 0) > System.currentTimeMillis() + 1500) return;
        String next = p.getString("next", null);
        p.edit().clear().apply();
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        nm.cancel(ID_RUNNING);
        if (appVisible || !notificationsAllowed(ctx)) return;
        ensureChannels(ctx);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_DONE)
            .setSmallIcon(R.drawable.ic_stat_rest)
            .setContentTitle("Repos terminé")
            .setContentText(next == null || next.isEmpty() ? "C'est reparti pour la série suivante" : "À toi : " + next)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_SOUND)
            .setVibrate(VIBRATION)
            .setAutoCancel(true)
            .setTimeoutAfter(10 * 60 * 1000L)
            .setContentIntent(openApp(ctx));
        notify(nm, ID_DONE, b);
    }

    /** L'appli revient à l'écran : l'annonce « Repos terminé » n'a plus lieu d'être. */
    static void clearDone(Context ctx) {
        NotificationManagerCompat.from(ctx).cancel(ID_DONE);
    }

    private static final long[] VIBRATION = { 0, 300, 120, 300, 120, 500 };

    private static void notify(NotificationManagerCompat nm, int id, NotificationCompat.Builder b) {
        try {
            nm.notify(id, b.build());
        } catch (SecurityException e) {
            /* notifications refusées entre-temps : le minuteur de l'appli continue seul */
        }
    }

    private static void scheduleEnd(Context ctx, long endAt) {
        AlarmManager am = alarms(ctx);
        PendingIntent pi = broadcast(ctx, ACTION_END, 0);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
            // Alarmes exactes refusées par l'utilisateur : la fin peut alors arriver avec un peu de retard
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endAt, pi);
        } else {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, endAt, pi);
        }
    }

    private static void ensureChannels(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL_RUNNING) == null) {
            NotificationChannel running = new NotificationChannel(CHANNEL_RUNNING, "Repos en cours", NotificationManager.IMPORTANCE_LOW);
            running.setDescription("Compte à rebours du repos, visible sur l'écran verrouillé");
            running.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            running.setShowBadge(false);
            nm.createNotificationChannel(running);
        }
        if (nm.getNotificationChannel(CHANNEL_DONE) == null) {
            NotificationChannel done = new NotificationChannel(CHANNEL_DONE, "Fin du repos", NotificationManager.IMPORTANCE_HIGH);
            done.setDescription("Son et vibration quand le repos est terminé");
            done.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            done.enableVibration(true);
            done.setVibrationPattern(VIBRATION);
            done.setShowBadge(false);
            nm.createNotificationChannel(done);
        }
    }

    private static PendingIntent broadcast(Context ctx, String action, int requestCode) {
        Intent i = new Intent(ctx, RestTimerReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(ctx, requestCode, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent openApp(Context ctx) {
        Intent i = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx, 3, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static AlarmManager alarms(Context ctx) {
        return ctx.getSystemService(AlarmManager.class);
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
