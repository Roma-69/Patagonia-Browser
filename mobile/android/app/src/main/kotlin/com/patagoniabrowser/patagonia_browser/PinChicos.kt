package com.patagoniabrowser.patagonia_browser

import android.content.Context
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/**
 * PIN del modo chicos (igual que en la PC): prenderlo pide elegir un PIN y apagarlo pide
 * ese PIN, así los chicos no lo sacan. Se guarda solo la "huella" del PIN (PBKDF2), nunca
 * el PIN, en una preferencia aparte de las de Flutter. 5 intentos mal traban 1 minuto.
 */
object PinChicos {
    private const val PREFS = "patagonia_pin_chicos"
    private const val HUELLA = "huella"
    private const val FALLIDOS = "fallidos"
    private const val BLOQUEADO_HASTA = "bloqueadoHasta"
    private const val VUELTAS = 60_000
    private const val MAX_INTENTOS = 5
    private const val ESPERA_MS = 60_000L
    private val FORMATO = Regex("^\\d{4,8}$")

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun existe(context: Context): Boolean = prefs(context).getString(HUELLA, null) != null

    @Synchronized
    fun poner(context: Context, pin: String?): Boolean {
        if (pin == null || !FORMATO.matches(pin)) return false
        val sal = ByteArray(16).also { SecureRandom().nextBytes(it) }
        val huella = "pbkdf2:${hex(sal)}:${hex(derivar(pin, sal))}"
        return prefs(context).edit()
            .putString(HUELLA, huella)
            .putInt(FALLIDOS, 0)
            .putLong(BLOQUEADO_HASTA, 0L)
            .commit()
    }

    /**
     * Si el PIN es correcto lo borra (el modo chicos se apaga).
     * Respuestas: "ok", "sinpin", "incorrecto" o "espera:<segundos>".
     */
    @Synchronized
    fun quitar(context: Context, pin: String?): String {
        val preferencias = prefs(context)
        val guardada = preferencias.getString(HUELLA, null) ?: return "sinpin"
        val ahora = System.currentTimeMillis()
        val hasta = preferencias.getLong(BLOQUEADO_HASTA, 0L)
        if (ahora < hasta) return "espera:${(hasta - ahora + 999) / 1000}"
        val partes = guardada.split(':')
        val correcto = try {
            partes.size == 3 && pin != null && FORMATO.matches(pin) &&
                MessageDigest.isEqual(derivar(pin, unhex(partes[1])), unhex(partes[2]))
        } catch (_: Exception) {
            false
        }
        if (correcto) {
            preferencias.edit().clear().commit()
            return "ok"
        }
        val fallidos = preferencias.getInt(FALLIDOS, 0) + 1
        if (fallidos >= MAX_INTENTOS) {
            preferencias.edit().putInt(FALLIDOS, 0).putLong(BLOQUEADO_HASTA, ahora + ESPERA_MS).commit()
        } else {
            preferencias.edit().putInt(FALLIDOS, fallidos).commit()
        }
        return "incorrecto"
    }

    private fun derivar(pin: String, sal: ByteArray): ByteArray =
        SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
            .generateSecret(PBEKeySpec(pin.toCharArray(), sal, VUELTAS, 256))
            .encoded

    private fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }

    private fun unhex(texto: String): ByteArray =
        ByteArray(texto.length / 2) { texto.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
}
