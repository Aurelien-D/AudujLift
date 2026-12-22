package app.audujlift;

import android.app.Activity;
import android.os.Bundle;
import android.widget.ScrollView;
import android.widget.TextView;

/** Règles de confidentialité, ouvertes depuis l'écran d'autorisation de Health Connect : Android refuse l'accès sans elles. */
public class HealthRationaleActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        int padding = Math.round(24 * getResources().getDisplayMetrics().density);
        TextView text = new TextView(this);
        text.setText(R.string.health_rationale);
        text.setTextSize(17);
        text.setLineSpacing(0, 1.2f);
        text.setPadding(padding, padding, padding, padding);
        ScrollView scroll = new ScrollView(this);
        scroll.setFitsSystemWindows(true);
        scroll.addView(text);
        setContentView(scroll);
    }
}
