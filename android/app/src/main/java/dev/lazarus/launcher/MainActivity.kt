package dev.lazarus.launcher

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/**
 * Launcher de Lazarus: una app fina que envuelve el panel web del agente en un
 * WebView. Como el agente corre en el propio dispositivo, por defecto abre el
 * panel en loopback (http://127.0.0.1:8420/), que el agente acepta sin token.
 *
 * Además actúa como handler del sistema para enlaces magnet y archivos
 * .torrent: cuando Android entrega uno (al pulsar un magnet en el navegador o
 * abrir un .torrent descargado), lo enviamos al agente local y abrimos el panel
 * de descargas. El agente acepta peticiones de loopback sin token.
 *
 * Mantén pulsado en cualquier punto para cambiar la dirección (p. ej. la IP de
 * la LAN o el nombre de Tailscale, añadiendo ?token=… para acceso remoto).
 */
class MainActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private val prefs by lazy { getSharedPreferences("lazarus", Context.MODE_PRIVATE) }

    // Callback pendiente del <input type="file"> del panel (p. ej. "Subir .torrent").
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null

    // Selector de archivos del sistema para el WebView. Usamos un tipo genérico
    // ("*/*") porque muchos gestores de archivos no asignan MIME a los .torrent y
    // un filtro estricto los dejaría sin poder seleccionarse.
    private val pickFile =
        registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
            fileChooserCallback?.onReceiveValue(if (uri != null) arrayOf(uri) else null)
            fileChooserCallback = null
        }

    companion object {
        // El agente corre en el propio dispositivo: por defecto abrimos el panel
        // en loopback, que el agente acepta sin token. Cero configuración.
        private const val DEFAULT_URL = "http://127.0.0.1:8420/"
        // Base del agente local para enviar los torrents capturados del sistema.
        private const val AGENT = "http://127.0.0.1:8420"
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            webViewClient = WebViewClient()
            // El WebChromeClient por defecto NO abre selector de archivos: hay que
            // implementar onShowFileChooser para que <input type="file"> funcione.
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    view: WebView?,
                    callback: ValueCallback<Array<Uri>>,
                    params: FileChooserParams?,
                ): Boolean {
                    fileChooserCallback?.onReceiveValue(null)
                    fileChooserCallback = callback
                    return try {
                        pickFile.launch("*/*")
                        true
                    } catch (e: Exception) {
                        fileChooserCallback = null
                        false
                    }
                }
            }
            setOnLongClickListener {
                askForUrl()
                true
            }
        }
        setContentView(webView)

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) webView.goBack() else finish()
                }
            },
        )

        // Carga la dirección guardada o, en el primer arranque, el panel local
        // por defecto. Mantén pulsado para cambiarla (p. ej. a la IP de la LAN).
        val url = prefs.getString("server_url", null)
        webView.loadUrl(if (url.isNullOrBlank()) DEFAULT_URL else url)

        handleTorrentIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleTorrentIntent(intent)
    }

    /**
     * Si la app se ha lanzado para abrir un magnet o un .torrent, lo extrae del
     * intent y lo envía al agente local. El POST corre en segundo plano.
     */
    private fun handleTorrentIntent(intent: Intent?) {
        if (intent == null) return
        when (intent.action) {
            Intent.ACTION_VIEW -> {
                val data = intent.data ?: return
                if (data.scheme == "magnet") sendMagnet(data.toString())
                else sendTorrentFromUri(data)
            }
            Intent.ACTION_SEND -> {
                val text = intent.getStringExtra(Intent.EXTRA_TEXT)
                if (text != null && text.startsWith("magnet:")) {
                    sendMagnet(text)
                    return
                }
                @Suppress("DEPRECATION")
                val stream = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
                if (stream != null) sendTorrentFromUri(stream)
            }
        }
    }

    private fun sendMagnet(magnet: String) {
        thread {
            val ok = postJson("$AGENT/api/downloads", "{\"magnet\":${jsonString(magnet)}}")
            afterAdd(ok)
        }
    }

    private fun sendTorrentFromUri(uri: Uri) {
        thread {
            val bytes = try {
                contentResolver.openInputStream(uri)?.use { it.readBytes() }
            } catch (e: Exception) {
                null
            }
            val ok = if (bytes != null && bytes.isNotEmpty()) {
                postBytes("$AGENT/api/downloads/file", bytes)
            } else {
                false
            }
            afterAdd(ok)
        }
    }

    /** Muestra el resultado y lleva al usuario al panel para ver el progreso. */
    private fun afterAdd(ok: Boolean) {
        runOnUiThread {
            Toast.makeText(
                this,
                if (ok) "Añadido a Lazarus" else "No se pudo añadir a Lazarus",
                Toast.LENGTH_LONG,
            ).show()
            val saved = prefs.getString("server_url", null)
            // Con el panel local llevamos al dashboard, donde están las descargas.
            webView.loadUrl(if (saved.isNullOrBlank()) "$AGENT/#dashboard" else saved)
        }
    }

    private fun postJson(urlStr: String, body: String): Boolean =
        post(urlStr, "application/json", body.toByteArray(Charsets.UTF_8))

    private fun postBytes(urlStr: String, body: ByteArray): Boolean =
        post(urlStr, "application/x-bittorrent", body)

    private fun post(urlStr: String, contentType: String, body: ByteArray): Boolean {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 5000
                readTimeout = 8000
                setRequestProperty("Content-Type", contentType)
            }
            conn.outputStream.use { it.write(body) }
            conn.responseCode in 200..299
        } catch (e: Exception) {
            false
        } finally {
            conn?.disconnect()
        }
    }

    /** Serializa una cadena como literal JSON con las comillas incluidas. */
    private fun jsonString(s: String): String {
        val sb = StringBuilder("\"")
        for (c in s) {
            when (c) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                else -> sb.append(c)
            }
        }
        sb.append("\"")
        return sb.toString()
    }

    private fun askForUrl() {
        val input = EditText(this).apply {
            hint = "http://192.168.1.50:8420/"
            setText(prefs.getString("server_url", DEFAULT_URL))
            setSelection(text.length)
        }
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 24, 48, 0)
            gravity = Gravity.CENTER
            addView(input)
        }
        AlertDialog.Builder(this)
            .setTitle("Dirección de Lazarus")
            .setMessage("Pega la URL del panel (incluye ?token=… para entrar directo).")
            .setView(container)
            .setPositiveButton("Conectar") { _, _ ->
                val value = input.text.toString().trim()
                if (value.isNotBlank()) {
                    prefs.edit().putString("server_url", value).apply()
                    webView.loadUrl(value)
                }
            }
            .setCancelable(prefs.getString("server_url", null) != null)
            .show()
    }
}
