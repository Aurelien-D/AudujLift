package app.audujlift;

import android.util.AtomicFile;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * Accès personnels (clé Gemini, Strava, Open Food Facts) rangés dans le dossier « no_backup » de l'appli :
 * Android ne le copie jamais, ni dans la sauvegarde Google, ni lors du passage à un nouveau téléphone.
 */
@CapacitorPlugin(name = "Secrets")
public class SecretsPlugin extends Plugin {

    /** AtomicFile : une écriture interrompue laisse l'ancien contenu intact. */
    private AtomicFile file() {
        return new AtomicFile(new File(getContext().getNoBackupFilesDir(), "acces.json"));
    }

    @PluginMethod
    public void load(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            ret.put("value", new String(file().readFully(), StandardCharsets.UTF_8));
        } catch (FileNotFoundException e) {
            // Rien d'enregistré pour l'instant
        } catch (IOException e) {
            call.reject("Lecture des accès impossible", e);
            return;
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void save(PluginCall call) {
        String value = call.getString("value");
        if (value == null) {
            call.reject("Contenu manquant");
            return;
        }
        AtomicFile file = file();
        FileOutputStream out = null;
        try {
            out = file.startWrite();
            out.write(value.getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
        } catch (IOException e) {
            if (out != null) file.failWrite(out);
            call.reject("Enregistrement des accès impossible", e);
            return;
        }
        call.resolve();
    }
}
