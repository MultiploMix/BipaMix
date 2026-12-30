package com.multiplomix.bipamix

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.media.AudioManager
import android.media.ToneGenerator
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import com.google.mlkit.vision.barcode.BarcodeScanner
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class MainActivity : AppCompatActivity() {

    private lateinit var workspaceContainer: LinearLayout
    private lateinit var scannerPanel: FrameLayout
    private lateinit var cameraPreview: PreviewView
    private lateinit var scannerOverlay: ScannerOverlayView
    private lateinit var scannerModeTitle: TextView
    private lateinit var scannerHudSub: TextView
    private lateinit var scannerFeedbackPill: TextView
    private lateinit var btnTorch: Button
    private lateinit var btnZoom: Button
    private lateinit var btnFlipCam: Button
    private lateinit var btnCloseScanner: Button
    private lateinit var updateBanner: LinearLayout
    private lateinit var updateBannerText: TextView
    private lateinit var btnUpdateNow: Button
    private lateinit var webView: WebView

    private lateinit var cameraExecutor: ExecutorService
    private lateinit var barcodeScanner: BarcodeScanner
    private var cameraProvider: ProcessCameraProvider? = null
    private var camera: Camera? = null
    private var toneGenerator: ToneGenerator? = null

    @Volatile private var scannerActive = false
    @Volatile private var reviewPaused = false
    @Volatile private var currentMode = "order"
    @Volatile private var scannerOpenedAtMs = 0L
    @Volatile private var lastScannedCode = ""
    @Volatile private var lastScannedAtMs = 0L
    @Volatile private var pendingModeAfterPermission: String? = null

    private var torchEnabled = false
    private var useFrontCamera = false
    private val zoomSteps = floatArrayOf(1.0f, 1.5f, 2.0f)
    private var zoomIndex = 0
    private var latestApkDownloadUrl: String? = null

    private val cameraPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            val mode = pendingModeAfterPermission ?: currentMode
            pendingModeAfterPermission = null
            openScannerInternal(mode)
        } else {
            Toast.makeText(this, "Permissão de câmera necessária para bipar.", Toast.LENGTH_LONG).show()
            notifyWebScannerClosed()
        }
    }

    @SuppressLint("SetJavaScriptEnabled", "ClickableViewAccessibility")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(R.layout.activity_main)

        workspaceContainer = findViewById(R.id.workspaceContainer)
        scannerPanel = findViewById(R.id.scannerPanel)
        cameraPreview = findViewById(R.id.cameraPreview)
        scannerOverlay = findViewById(R.id.scannerOverlay)
        scannerModeTitle = findViewById(R.id.scannerModeTitle)
        scannerHudSub = findViewById(R.id.scannerHudSub)
        scannerFeedbackPill = findViewById(R.id.scannerFeedbackPill)
        btnTorch = findViewById(R.id.btnTorch)
        btnZoom = findViewById(R.id.btnZoom)
        btnFlipCam = findViewById(R.id.btnFlipCam)
        btnCloseScanner = findViewById(R.id.btnCloseScanner)
        updateBanner = findViewById(R.id.updateBanner)
        updateBannerText = findViewById(R.id.updateBannerText)
        btnUpdateNow = findViewById(R.id.btnUpdateNow)
        webView = findViewById(R.id.webView)

        cameraExecutor = Executors.newSingleThreadExecutor()
        barcodeScanner = BarcodeScanning.getClient(
            BarcodeScannerOptions.Builder()
                .setBarcodeFormats(
                    Barcode.FORMAT_QR_CODE,
                    Barcode.FORMAT_EAN_13,
                    Barcode.FORMAT_EAN_8,
                    Barcode.FORMAT_UPC_A,
                    Barcode.FORMAT_UPC_E,
                    Barcode.FORMAT_CODE_128,
                    Barcode.FORMAT_CODE_39,
                    Barcode.FORMAT_CODE_93,
                    Barcode.FORMAT_ITF,
                    Barcode.FORMAT_CODABAR,
                    Barcode.FORMAT_DATA_MATRIX
                )
                .build()
        )
        try {
            toneGenerator = ToneGenerator(AudioManager.STREAM_MUSIC, 90)
        } catch (_: Exception) {}

        setupScannerControls()
        setupWebView()
        applyResponsiveSplitLayout()
        checkForGithubUpdate()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (scannerActive) {
                    closeScannerInternal(notifyWeb = true)
                } else if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun setupScannerControls() {
        btnCloseScanner.setOnClickListener {
            closeScannerInternal(notifyWeb = true)
        }

        btnTorch.setOnClickListener {
            val cam = camera ?: return@setOnClickListener
            if (!cam.cameraInfo.hasFlashUnit()) {
                Toast.makeText(this, "Este aparelho não possui flash na câmera ativa.", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            torchEnabled = !torchEnabled
            cam.cameraControl.enableTorch(torchEnabled)
            btnTorch.text = if (torchEnabled) "Luz ON" else "Luz"
            btnTorch.setBackgroundColor(Color.parseColor(if (torchEnabled) "#EA580C" else "#1F2937"))
        }

        btnZoom.setOnClickListener {
            zoomIndex = (zoomIndex + 1) % zoomSteps.size
            val ratio = zoomSteps[zoomIndex]
            camera?.cameraControl?.setZoomRatio(ratio)
            btnZoom.text = String.format("%.1fx", ratio)
        }

        btnFlipCam.setOnClickListener {
            useFrontCamera = !useFrontCamera
            torchEnabled = false
            btnTorch.text = "Luz"
            btnTorch.setBackgroundColor(Color.parseColor("#1F2937"))
            if (scannerActive) startCameraX()
        }

        cameraPreview.setOnTouchListener { _, event ->
            if (event.action == MotionEvent.ACTION_UP) {
                val cam = camera ?: return@setOnTouchListener false
                val point = cameraPreview.meteringPointFactory.createPoint(event.x, event.y)
                val action = FocusMeteringAction.Builder(point, FocusMeteringAction.FLAG_AF or FocusMeteringAction.FLAG_AE)
                    .setAutoCancelDuration(3, TimeUnit.SECONDS)
                    .build()
                cam.cameraControl.startFocusAndMetering(action)
                scannerOverlay.flash("#F97316", 180L)
            }
            true
        }

        btnUpdateNow.setOnClickListener {
            val url = latestApkDownloadUrl ?: return@setOnClickListener
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            cacheMode = WebSettings.LOAD_DEFAULT
            userAgentString = "$userAgentString BipaMixAndroid/2.0"
        }

        webView.addJavascriptInterface(BipaMixNativeBridge(), "BipaMixNative")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                return super.onConsoleMessage(consoleMessage)
            }
        }

        webView.loadUrl("https://appassets.androidplatform.net/assets/index.html")
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        applyResponsiveSplitLayout()
    }

    private fun applyResponsiveSplitLayout() {
        val widthDp = resources.configuration.screenWidthDp
        val isTabletLandscape = widthDp >= 720
        workspaceContainer.orientation = if (isTabletLandscape) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL

        val scannerParams = scannerPanel.layoutParams as LinearLayout.LayoutParams
        val webParams = webView.layoutParams as LinearLayout.LayoutParams

        if (isTabletLandscape) {
            scannerParams.width = 0
            scannerParams.height = LinearLayout.LayoutParams.MATCH_PARENT
            scannerParams.weight = 0.44f

            webParams.width = 0
            webParams.height = LinearLayout.LayoutParams.MATCH_PARENT
            webParams.weight = if (scannerActive) 0.56f else 1f
        } else {
            scannerParams.width = LinearLayout.LayoutParams.MATCH_PARENT
            scannerParams.height = 0
            scannerParams.weight = 0.45f

            webParams.width = LinearLayout.LayoutParams.MATCH_PARENT
            webParams.height = 0
            webParams.weight = if (scannerActive) 0.55f else 1f
        }

        scannerPanel.layoutParams = scannerParams
        webView.layoutParams = webParams
    }

    private fun openScannerInternal(mode: String) {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            pendingModeAfterPermission = mode
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
            return
        }

        currentMode = mode
        reviewPaused = false
        scannerActive = true
        scannerOpenedAtMs = SystemClock.elapsedRealtime()
        lastScannedCode = ""
        lastScannedAtMs = 0L

        updateModeLabel(mode)
        scannerPanel.visibility = View.VISIBLE
        applyResponsiveSplitLayout()
        startCameraX()
    }

    private fun closeScannerInternal(notifyWeb: Boolean) {
        scannerActive = false
        torchEnabled = false
        btnTorch.text = "Luz"
        btnTorch.setBackgroundColor(Color.parseColor("#1F2937"))
        cameraProvider?.unbindAll()
        camera = null
        scannerPanel.visibility = View.GONE
        applyResponsiveSplitLayout()
        if (notifyWeb) notifyWebScannerClosed()
    }

    private fun notifyWebScannerClosed() {
        webView.post {
            webView.evaluateJavascript("window.nativeScannerClosed && window.nativeScannerClosed();", null)
        }
    }

    private fun updateModeLabel(mode: String) {
        val label = when (mode) {
            "order" -> "BIPAR ETIQUETA (QR)"
            "product" -> "BIPAR PRODUTOS (EAN / SKU)"
            "list" -> "BIPAR QR MESTRE DA LISTA"
            "staff" -> "BIPAR CRACHÁ DO OPERADOR"
            "ean-catalog" -> "CADASTRAR CÓDIGO DE BARRAS"
            else -> "LEITOR NATIVO ML KIT"
        }
        scannerModeTitle.text = label
    }

    private fun startCameraX() {
        val providerFuture = ProcessCameraProvider.getInstance(this)
        providerFuture.addListener({
            try {
                val provider = providerFuture.get()
                cameraProvider = provider
                provider.unbindAll()

                val selector = if (useFrontCamera) {
                    CameraSelector.DEFAULT_FRONT_CAMERA
                } else {
                    CameraSelector.DEFAULT_BACK_CAMERA
                }

                val preview = Preview.Builder().build().also {
                    it.surfaceProvider = cameraPreview.surfaceProvider
                }

                val resolutionSelector = ResolutionSelector.Builder()
                    .setResolutionStrategy(ResolutionStrategy.HIGHEST_AVAILABLE_STRATEGY)
                    .build()

                val analysis = ImageAnalysis.Builder()
                    .setResolutionSelector(resolutionSelector)
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()

                analysis.setAnalyzer(cameraExecutor) { imageProxy ->
                    analyzeFrame(imageProxy)
                }

                camera = provider.bindToLifecycle(this, selector, preview, analysis)
                camera?.cameraControl?.setZoomRatio(zoomSteps[zoomIndex])
            } catch (e: Exception) {
                Toast.makeText(this, "Erro ao iniciar câmera: ${e.localizedMessage}", Toast.LENGTH_LONG).show()
            }
        }, ContextCompat.getMainExecutor(this))
    }

    @androidx.annotation.OptIn(androidx.camera.core.ExperimentalGetImage::class)
    private fun analyzeFrame(imageProxy: ImageProxy) {
        if (!scannerActive || reviewPaused) {
            imageProxy.close()
            return
        }
        val mediaImage = imageProxy.image
        if (mediaImage == null) {
            imageProxy.close()
            return
        }
        val inputImage = InputImage.fromMediaImage(mediaImage, imageProxy.imageInfo.rotationDegrees)
        barcodeScanner.process(inputImage)
            .addOnSuccessListener { barcodes ->
                if (!scannerActive || reviewPaused || barcodes.isEmpty()) return@addOnSuccessListener
                val candidate = pickBestBarcode(barcodes) ?: return@addOnSuccessListener
                val raw = candidate.rawValue?.trim().orEmpty()
                if (raw.isEmpty()) return@addOnSuccessListener

                val now = SystemClock.elapsedRealtime()
                val sameCode = raw == lastScannedCode
                if (sameCode && (now - lastScannedAtMs) < 1350L) {
                    return@addOnSuccessListener
                }
                lastScannedCode = raw
                lastScannedAtMs = now
                val elapsed = now - scannerOpenedAtMs

                runOnUiThread {
                    dispatchScannedCode(raw, elapsed)
                }
            }
            .addOnCompleteListener {
                imageProxy.close()
            }
    }

    private fun pickBestBarcode(barcodes: List<Barcode>): Barcode? {
        // Prioriza QR quando está esperando etiqueta/lista/crachá, e EAN/1D quando está bipando produto
        if (currentMode == "order" || currentMode == "list" || currentMode == "staff") {
            barcodes.firstOrNull { it.format == Barcode.FORMAT_QR_CODE }?.let { return it }
        } else if (currentMode == "product" || currentMode == "ean-catalog") {
            barcodes.firstOrNull { it.format != Barcode.FORMAT_QR_CODE }?.let { return it }
        }
        return barcodes.firstOrNull()
    }

    private fun dispatchScannedCode(code: String, elapsedMs: Long) {
        if (!scannerActive || reviewPaused) return
        scannerOverlay.flash("#10B981", 280L)
        playFeedback(ok = true)

        val modeJs = JSONObject.quote(currentMode)
        val codeJs = JSONObject.quote(code)
        val script = "(function(){ return window.receiveNativeScan ? window.receiveNativeScan($modeJs, $codeJs, $elapsedMs) : ''; })();"

        webView.evaluateJavascript(script) { result ->
            val cleaned = result?.trim()?.removeSurrounding("\"") ?: ""
            if (cleaned == "product" || cleaned == "order" || cleaned == "list") {
                currentMode = cleaned
                updateModeLabel(cleaned)
                lastScannedCode = ""
            }
        }
    }

    private fun playFeedback(ok: Boolean) {
        try {
            toneGenerator?.startTone(
                if (ok) ToneGenerator.TONE_PROP_BEEP else ToneGenerator.TONE_SUP_ERROR,
                if (ok) 85 else 180
            )
        } catch (_: Exception) {}

        try {
            val duration = if (ok) 45L else 180L
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                vm.defaultVibrator.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                val v = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    v.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE))
                } else {
                    @Suppress("DEPRECATION")
                    v.vibrate(duration)
                }
            }
        } catch (_: Exception) {}
    }

    private fun checkForGithubUpdate() {
        Thread {
            try {
                val conn = URL("https://api.github.com/repos/MultiploMix/BipaMix/releases/latest").openConnection() as HttpURLConnection
                conn.connectTimeout = 5000
                conn.readTimeout = 5000
                conn.setRequestProperty("Accept", "application/vnd.github+json")
                if (conn.responseCode != 200) return@Thread
                val body = conn.inputStream.bufferedReader().readText()
                val json = JSONObject(body)
                val tag = json.optString("tag_name", "")
                val assets = json.optJSONArray("assets") ?: return@Thread
                var apkUrl: String? = null
                for (i in 0 until assets.length()) {
                    val a = assets.getJSONObject(i)
                    if (a.optString("name", "").endsWith(".apk", ignoreCase = true)) {
                        apkUrl = a.optString("browser_download_url", "")
                        break
                    }
                }
                val currentVersion = packageManager.getPackageInfo(packageName, 0).versionName ?: ""
                if (!apkUrl.isNullOrBlank() && tag.isNotBlank() && !currentVersion.contains(tag.removePrefix("v"), ignoreCase = true)) {
                    latestApkDownloadUrl = apkUrl
                    runOnUiThread {
                        updateBannerText.text = "Nova versão $tag do BipaMix Android disponível"
                        updateBanner.visibility = View.VISIBLE
                    }
                }
            } catch (_: Exception) {}
        }.start()
    }

    inner class BipaMixNativeBridge {
        @JavascriptInterface
        fun open(mode: String?) {
            val m = mode?.trim().takeUnless { it.isNullOrEmpty() } ?: "order"
            runOnUiThread { openScannerInternal(m) }
        }

        @JavascriptInterface
        fun close() {
            runOnUiThread { closeScannerInternal(notifyWeb = false) }
        }

        @JavascriptInterface
        fun phase(mode: String?) {
            val m = mode?.trim().takeUnless { it.isNullOrEmpty() } ?: return
            currentMode = m
            lastScannedCode = ""
            runOnUiThread { updateModeLabel(m) }
        }

        @JavascriptInterface
        fun review(paused: Boolean) {
            reviewPaused = paused
        }

        @JavascriptInterface
        fun discard(previousCode: String?) {
            if (previousCode.isNullOrBlank() || previousCode == lastScannedCode) {
                lastScannedCode = ""
                lastScannedAtMs = 0L
            }
        }

        @JavascriptInterface
        fun supportsMode(mode: String?): Boolean {
            return mode in setOf("order", "product", "list", "staff", "ean-catalog")
        }

        @JavascriptInterface
        fun vibrate(ok: Boolean) {
            runOnUiThread { playFeedback(ok) }
        }

        @JavascriptInterface
        fun updateHud(orderJson: String?, feedbackType: String?, feedbackMsg: String?) {
            runOnUiThread {
                try {
                    if (!orderJson.isNullOrBlank()) {
                        val obj = JSONObject(orderJson)
                        if (obj.optBoolean("hasOrder", false)) {
                            val id = obj.optString("orderId", "")
                            val done = obj.optInt("done", 0)
                            val total = obj.optInt("total", 0)
                            val next = obj.optString("nextText", "")
                            scannerHudSub.text = "Pedido #$id · $done/$total · $next"
                        } else {
                            scannerHudSub.text = obj.optString("nextText", "Aponte para o QR da etiqueta")
                        }
                    }
                    if (!feedbackMsg.isNullOrBlank()) {
                        scannerFeedbackPill.text = feedbackMsg
                        when (feedbackType) {
                            "err" -> {
                                scannerFeedbackPill.setBackgroundColor(Color.parseColor("#DC2626"))
                                scannerFeedbackPill.setTextColor(Color.WHITE)
                                scannerOverlay.flash("#EF4444", 420L)
                                playFeedback(ok = false)
                            }
                            "warn" -> {
                                scannerFeedbackPill.setBackgroundColor(Color.parseColor("#D97706"))
                                scannerFeedbackPill.setTextColor(Color.WHITE)
                                scannerOverlay.flash("#F59E0B", 320L)
                            }
                            "ok" -> {
                                scannerFeedbackPill.setBackgroundColor(Color.parseColor("#065F46"))
                                scannerFeedbackPill.setTextColor(Color.WHITE)
                            }
                            else -> {
                                scannerFeedbackPill.setBackgroundColor(Color.parseColor("#CC0B0C0E"))
                                scannerFeedbackPill.setTextColor(Color.parseColor("#D1D5DB"))
                            }
                        }
                    }
                } catch (_: Exception) {}
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        cameraProvider?.unbindAll()
        barcodeScanner.close()
        cameraExecutor.shutdown()
        toneGenerator?.release()
    }
}
