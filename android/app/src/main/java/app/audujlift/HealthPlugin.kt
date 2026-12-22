package app.audujlift

import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.LocalDate
import java.time.LocalTime
import java.time.Period
import java.time.ZoneId
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Lecture de Health Connect, l'espace commun aux applis de santé du téléphone (montre, balance, podomètre) :
 * pas, sommeil et poids. Lecture seule : l'appli n'y écrit rien.
 */
@CapacitorPlugin(name = "Health")
class HealthPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private val permissions = mapOf(
        "steps" to HealthPermission.getReadPermission(StepsRecord::class),
        "sleep" to HealthPermission.getReadPermission(SleepSessionRecord::class),
        "weight" to HealthPermission.getReadPermission(WeightRecord::class),
    )

    override fun handleOnDestroy() = scope.cancel()

    private fun available() = HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE

    private suspend fun granted(): List<String> {
        val all = HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()
        return permissions.filterValues { it in all }.keys.toList()
    }

    /** Travail en arrière-plan ; toute erreur est renvoyée à la page. */
    private fun run(call: PluginCall, work: suspend () -> JSObject) {
        scope.launch {
            try {
                call.resolve(work())
            } catch (e: Exception) {
                call.reject(e.message ?: "Health Connect ne répond pas", e)
            }
        }
    }

    private suspend fun state(): JSObject {
        val availability = when (HealthConnectClient.getSdkStatus(context)) {
            HealthConnectClient.SDK_AVAILABLE -> "ok"
            // Jusqu'à Android 13, Health Connect est une appli à installer ou à mettre à jour
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "install"
            else -> "none"
        }
        return JSObject().put("availability", availability).put("granted", JSArray(if (availability == "ok") granted() else emptyList<String>()))
    }

    @PluginMethod
    fun status(call: PluginCall) = run(call) { state() }

    /** Ouvre l'écran d'autorisation d'Android, puis renvoie le nouvel état. */
    @PluginMethod
    fun connect(call: PluginCall) {
        if (!available()) return run(call) { state() }
        val contract = PermissionController.createRequestPermissionResultContract()
        startActivityForResult(call, contract.createIntent(context, permissions.values.toSet()), "connected")
    }

    @ActivityCallback
    private fun connected(call: PluginCall?, @Suppress("UNUSED_PARAMETER") result: ActivityResult) {
        if (call != null) run(call) { state() }
    }

    /** Ouvre Health Connect (autorisations, applis reliées), ou sa page d'installation s'il manque. */
    @PluginMethod
    fun open(call: PluginCall) {
        val intent = if (available()) {
            Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS)
        } else {
            Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata"))
        }
        try {
            activity.startActivity(intent)
            call.resolve()
        } catch (e: Exception) {
            call.reject("Impossible d'ouvrir Health Connect", e)
        }
    }

    /**
     * Données des `days` derniers jours, selon les autorisations données. Pas et sommeil : totaux par jour calculés par Android,
     * qui ne compte pas deux fois une marche vue par le téléphone et par la montre.
     */
    @PluginMethod
    fun read(call: PluginCall) = run(call) {
        val client = HealthConnectClient.getOrCreate(context)
        val granted = granted()
        val tomorrow = LocalDate.now().plusDays(1)
        val first = tomorrow.minusDays((call.getInt("days") ?: 30).toLong())
        val day = Period.ofDays(1)

        val steps = JSObject()
        if ("steps" in granted) {
            val range = TimeRangeFilter.between(first.atStartOfDay(), tomorrow.atStartOfDay())
            for (group in client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(StepsRecord.COUNT_TOTAL), range, day))) {
                group.result[StepsRecord.COUNT_TOTAL]?.let { steps.put(group.startTime.toLocalDate().toString(), it) }
            }
        }

        // Une nuit va de 18 h à 18 h et compte pour le jour du réveil
        val sleep = JSObject()
        if ("sleep" in granted) {
            val evening = LocalTime.of(18, 0)
            val range = TimeRangeFilter.between(first.minusDays(1).atTime(evening), tomorrow.minusDays(1).atTime(evening))
            for (group in client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(SleepSessionRecord.SLEEP_DURATION_TOTAL), range, day))) {
                group.result[SleepSessionRecord.SLEEP_DURATION_TOTAL]?.let { sleep.put(group.startTime.toLocalDate().plusDays(1).toString(), it.toMinutes()) }
            }
        }

        // Première pesée de chaque jour : à jeun le plus souvent, et elle ne change plus ensuite
        val weight = JSObject()
        if ("weight" in granted) {
            val range = TimeRangeFilter.between(first.atStartOfDay(), tomorrow.atStartOfDay())
            var page: String? = null
            do {
                val response = client.readRecords(ReadRecordsRequest(WeightRecord::class, range, ascendingOrder = true, pageToken = page))
                for (record in response.records) {
                    val date = record.time.atZone(record.zoneOffset ?: ZoneId.systemDefault()).toLocalDate().toString()
                    if (!weight.has(date)) weight.put(date, record.weight.inKilograms)
                }
                page = response.pageToken
            } while (!page.isNullOrEmpty())
        }
        JSObject().put("granted", JSArray(granted)).put("steps", steps).put("sleep", sleep).put("weight", weight)
    }
}
