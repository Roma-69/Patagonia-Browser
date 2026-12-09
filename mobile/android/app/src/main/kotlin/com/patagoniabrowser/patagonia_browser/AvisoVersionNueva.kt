package com.patagoniabrowser.patagonia_browser

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/**
 * Notificación de versión nueva, aunque Patagonia esté cerrada. Una vez por día Android
 * corre esta tarea (solo con internet): mira la lista pública de versiones en GitHub, la
 * misma que el aviso de adentro de la app (update_check.dart), y si hay una versión de
 * celular más nueva muestra una notificación. Tocarla baja el APK y abre el instalador
 * (Actualizacion.kt). No manda ningún dato de la persona; se apaga con el mismo interruptor
 * de Configuración ("Avisarme de versiones nuevas"). Cada versión se avisa una sola vez.
 */
object AvisoVersionNueva {
    const val ACCION = "com.patagoniabrowser.ACTUALIZAR"
    const val EXTRA_APK = "apk"
    private const val TAREA = 4207
    private const val CANAL = "versiones"
    private const val NOTIFICACION = 4207
    private const val RELEASES = "https://api.github.com/repos/Roma-69/Patagonia-Browser/releases?per_page=30"
    private const val PREFIJO = "movil-v"
    private const val AVISADA = "versionAvisada"

    /** Se llama cada vez que se abre Patagonia; si la tarea ya está programada no hace nada. */
    fun programar(context: Context) {
        val planificador = context.getSystemService(JobScheduler::class.java) ?: return
        if (planificador.getPendingJob(TAREA) != null) return
        val tarea = JobInfo.Builder(TAREA, ComponentName(context, Tarea::class.java))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPeriodic(TimeUnit.HOURS.toMillis(24))
            .setPersisted(true)
            .build()
        try {
            planificador.schedule(tarea)
        } catch (_: RuntimeException) {
            // Si Android no deja programarla, queda el aviso de adentro de la app.
        }
    }

    /** '1.4.3-prueba+20' → [1, 4, 3]. null si no es una versión. Igual que UpdateCheck.parse. */
    fun partes(version: String?): List<Int>? {
        val m = Regex("^v?(\\d+)\\.(\\d+)(?:\\.(\\d+))?").find(version?.trim() ?: return null) ?: return null
        return listOf(m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].ifEmpty { "0" }.toInt())
    }

    fun esMasNueva(candidata: String, instalada: String): Boolean {
        val a = partes(candidata) ?: return false
        val b = partes(instalada) ?: return false
        for (i in 0..2) if (a[i] != b[i]) return a[i] > b[i]
        return false
    }

    /** (versión, APK) de la versión de celular más nueva publicada, sin borradores ni pruebas. */
    fun ultima(json: String): Pair<String, String>? {
        val lista = try { JSONArray(json) } catch (_: Exception) { return null }
        var mejor: Pair<String, String>? = null
        for (i in 0 until lista.length()) {
            val item = lista.optJSONObject(i) ?: continue
            if (item.optBoolean("draft") || item.optBoolean("prerelease")) continue
            val etiqueta = item.optString("tag_name")
            if (!etiqueta.startsWith(PREFIJO)) continue
            val version = etiqueta.removePrefix(PREFIJO)
            if (partes(version) == null) continue
            val archivos = item.optJSONArray("assets") ?: continue
            var apk: String? = null
            for (j in 0 until archivos.length()) {
                val url = archivos.optJSONObject(j)?.optString("browser_download_url")
                if (Actualizacion.esValida(url)) { apk = url; break }
            }
            if (apk == null) continue
            if (mejor == null || esMasNueva(version, mejor.first)) mejor = version to apk
        }
        return mejor
    }

    /** La versión que hay que avisar, o null. "Patagonia Pruebas" (-prueba) avisa la última oficial. */
    fun aAvisar(json: String, instalada: String?, yaAvisada: String?): Pair<String, String>? {
        val ultima = ultima(json) ?: return null
        val actual = if (instalada == null || instalada.contains("-prueba")) "0.0.0" else instalada
        if (!esMasNueva(ultima.first, actual)) return null
        if (ultima.first == yaAvisada) return null
        return ultima
    }

    private fun revisar(context: Context) {
        // El mismo interruptor que Configuración → "Avisarme de versiones nuevas" (Flutter).
        val flutter = context.getSharedPreferences("FlutterSharedPreferences", Context.MODE_PRIVATE)
        if (!flutter.getBoolean("flutter.updateNotices", true)) return
        val propias = context.getSharedPreferences("aviso_version_nueva", Context.MODE_PRIVATE)
        val instalada = try {
            context.packageManager.getPackageInfo(context.packageName, 0).versionName
        } catch (_: PackageManager.NameNotFoundException) {
            return
        }
        val conexion = (URL(RELEASES).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 20_000
            setRequestProperty("Accept", "application/vnd.github+json")
            setRequestProperty("User-Agent", "Patagonia-Browser-Android")
        }
        val json = try {
            if (conexion.responseCode != HttpURLConnection.HTTP_OK) return
            conexion.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conexion.disconnect()
        }
        val (version, apk) = aAvisar(json, instalada, propias.getString(AVISADA, null)) ?: return
        if (mostrar(context, version, apk)) propias.edit().putString(AVISADA, version).apply()
    }

    private fun mostrar(context: Context, version: String, apk: String): Boolean {
        if (Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false // Sin permiso queda el aviso de adentro de la app; se reintenta mañana.
        }
        val manager = context.getSystemService(NotificationManager::class.java) ?: return false
        if (manager.getNotificationChannel(CANAL) == null) {
            manager.createNotificationChannel(
                NotificationChannel(CANAL, "Versiones nuevas", NotificationManager.IMPORTANCE_DEFAULT).apply {
                    description = "Avisa cuando hay una versión nueva de Patagonia"
                },
            )
        }
        val abrir = Intent(context, MainActivity::class.java).apply {
            action = ACCION
            putExtra(EXTRA_APK, apk)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        val tocar = PendingIntent.getActivity(
            context, NOTIFICACION, abrir, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val aviso = android.app.Notification.Builder(context, CANAL)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("Patagonia $version ya está disponible")
            .setContentText("Tocá acá para actualizar. No perdés favoritos ni historial.")
            .setContentIntent(tocar)
            .setAutoCancel(true)
            .build()
        manager.notify(NOTIFICACION, aviso)
        return true
    }

    class Tarea : JobService() {
        override fun onStartJob(params: JobParameters): Boolean {
            Thread {
                try {
                    revisar(applicationContext)
                } catch (_: Exception) {
                    // Sin internet o GitHub no contesta: mañana se vuelve a intentar.
                }
                jobFinished(params, false)
            }.start()
            return true
        }

        override fun onStopJob(params: JobParameters): Boolean = true
    }
}
