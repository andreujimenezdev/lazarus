package dev.lazarus.launcher

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import java.io.ByteArrayOutputStream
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

    // Permisión RUN_COMMAND de Termux: se pide solo cuando el agente está caído
    // al abrir Lazarus. Concedido una vez, los siguientes arranques son silenciosos.
    private val runCommandPerm =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (granted) sendRunCommand() else startTermuxActivityFallback()
        }

    companion object {
        // El agente corre en el propio dispositivo: por defecto abrimos el panel
        // en loopback, que el agente acepta sin token. Cero configuración.
        private const val DEFAULT_URL = "http://127.0.0.1:8420/"
        // Base del agente local para enviar los torrents capturados del sistema.
        private const val AGENT = "http://127.0.0.1:8420"
        // Límite de seguridad al leer un .torrent desde el proveedor de archivos.
        private const val MAX_TORRENT_BYTES = 10 * 1024 * 1024
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?,
                ): Boolean {
                    val scheme = request?.url?.scheme?.lowercase()
                    // Solo permitimos http/https dentro del WebView; bloquea file:// o javascript:
                    return scheme != "http" && scheme != "https"
                }
            }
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

        // Si el panel apunta al agente local, nos aseguramos de que esté vivo:
        // si al abrir Lazarus no responde, lo arrancamos dentro de Termux sin
        // sacar Termux a primer plano (RUN_COMMAND). Así el usuario no ve nunca
        // la pantalla de "sin conexión" por un agente caído.
        if (url.isNullOrBlank() || url.startsWith(AGENT)) {
            ensureAgentRunning()
        }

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
            val bytes = readBoundedBytes(uri, MAX_TORRENT_BYTES)
            val ok = if (bytes != null && bytes.isNotEmpty()) {
                postBytes("$AGENT/api/downloads/file", bytes)
            } else {
                false
            }
            afterAdd(ok)
        }
    }

    /** Lee un stream con tope de tamaño para evitar OOM con archivos enormes. */
    private fun readBoundedBytes(uri: Uri, maxBytes: Int): ByteArray? =
        try {
            contentResolver.openInputStream(uri)?.use { input ->
                val out = ByteArrayOutputStream()
                val buf = ByteArray(8192)
                var total = 0
                while (true) {
                    val n = input.read(buf)
                    if (n < 0) break
                    total += n
                    if (total > maxBytes) return null
                    out.write(buf, 0, n)
                }
                out.toByteArray()
            }
        } catch (e: Exception) {
            null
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

    /**
     * Comprueba si el agente responde en loopback y, si no, lo arranca dentro de
     * Termux. Estrategia por capas para no depender de un solo mecanismo:
     *   1) Margen inicial por si está levantándose.
     *   2) RUN_COMMAND (silencioso, sin sacar Termux a primer plano). Requiere que
     *      Termux lo permita; si no, no hace nada.
     *   3) Si tras unos segundos sigue caído, abrir Termux a primer plano: su
     *      shell de login arranca runsvdir → servicio lazarus. Es el fallback
     *      robusto (solo visible un instante).
     * En cuanto el agente responde, recarga el WebView y devuelve el launcher a
     * primer plano (el fallback pudo dejar a Termux encima).
     */
    private fun ensureAgentRunning() {
        thread {
            // 1) Margen inicial: hasta 3s por si está levantándose.
            for (i in 1..3) {
                if (healthOk()) return@thread
                Thread.sleep(1000)
            }
            // 2) Intento silencioso vía RUN_COMMAND (pedirá permiso la 1.ª vez).
            runOnUiThread { requestRunCommandAndStart() }
            for (i in 1..6) {
                Thread.sleep(1000)
                if (healthOk()) { reloadAndReturn(); return@thread }
            }
            // 3) Sigue caído: fallback robusto abriendo Termux a primer plano.
            runOnUiThread { startTermuxActivityFallback() }
            for (i in 1..25) {
                Thread.sleep(1000)
                if (healthOk()) { reloadAndReturn(); return@thread }
            }
            // Si ni así: el panel ya mostrará "Sin conexión" con reintentar.
        }
    }

    /** Recarga el panel y asegura que el launcher quede a primer plano. */
    private fun reloadAndReturn() {
        runOnUiThread {
            webView.reload()
            try {
                val intent = Intent(this, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
                }
                startActivity(intent)
            } catch (e: Exception) {
                // Si no se puede reordenar, al menos el WebView ya recargó.
            }
        }
    }

    /** ¿El agente responde OK en loopback? */
    private fun healthOk(): Boolean =
        try {
            val conn =
                (URL("$AGENT/api/health").openConnection() as HttpURLConnection).apply {
                    connectTimeout = 1500
                    readTimeout = 1500
                    useCaches = false
                    requestMethod = "GET"
                }
            conn.responseCode in 200..299
        } catch (e: Exception) {
            false
        }

    private fun requestRunCommandAndStart() {
        val perm = "com.termux.permission.RUN_COMMAND"
        if (checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED) {
            sendRunCommand()
        } else {
            runCommandPerm.launch(perm)
        }
    }

    /**
     * Envía a Termux un comando que arranca runsvdir (si no estaba) y sube el
     * servicio lazarus. RUN_COMMAND_BACKGROUND=true lo ejecuta sin mostrar la
     * terminal, así Termux no salta a primer plano. Es best-effort: si Termux no
     * lo permite o falla, ensureAgentRunning cae al fallback de abrir Termux.
     */
    private fun sendRunCommand() {
        try {
            // Arranque autónomo: arranca runsvdir directamente si no hay ninguno,
            // y sube el servicio. No depende de start-services.sh ni de $PATH.
            val cmd = (
                "SVDIR=\${PREFIX:-/data/data/com.termux/files/usr}/var/service; " +
                    "pgrep -f \"runsvdir \$SVDIR\" >/dev/null 2>&1 " +
                    "|| nohup \${PREFIX:-/data/data/com.termux/files/usr}/bin/runsvdir \"\$SVDIR\" >/dev/null 2>&1 & " +
                    "sleep 3; \${PREFIX:-/data/data/com.termux/files/usr}/bin/sv up lazarus 2>/dev/null; true"
                )
            val intent = Intent("com.termux.RUN_COMMAND").apply {
                setClassName("com.termux", "com.termux.app.RunCommandService")
                putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/sh")
                putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf("-c", cmd))
                putExtra("com.termux.RUN_COMMAND_WORKDIR", "/data/data/com.termux/files/home")
                putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
            }
            startService(intent)
        } catch (e: Exception) {
            // No fatal: ensureAgentRunning tiene el fallback de abrir Termux.
        }
    }

    /** Plan B si RUN_COMMAND no está disponible o el permiso se niega: abrir
     *  Termux (su shell login arranca start-services.sh → runsvdir → agente). */
    private fun startTermuxActivityFallback() {
        try {
            val intent = Intent().apply {
                setClassName("com.termux", "com.termux.app.TermuxActivity")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (e: Exception) {
            // Sin Termux no hay nada que hacer; el panel ya muestra "sin conexión".
        }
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
                val lower = value.lowercase()
                if (lower.startsWith("http://") || lower.startsWith("https://")) {
                    prefs.edit().putString("server_url", value).apply()
                    webView.loadUrl(value)
                } else {
                    Toast.makeText(
                        this,
                        "La URL debe empezar por http:// o https://",
                        Toast.LENGTH_SHORT,
                    ).show()
                }
            }
            .setCancelable(prefs.getString("server_url", null) != null)
            .show()
    }
}
