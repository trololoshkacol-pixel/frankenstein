package com.frankenstein.app

import android.app.Activity
import android.graphics.Bitmap
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.time.Instant
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.random.Random

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private val mainHandler = Handler(Looper.getMainLooper())
    private val workers = Executors.newCachedThreadPool()
    private val bootTime = System.currentTimeMillis()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webView = WebView(this)
        setContentView(webView)
        webView.setBackgroundColor(0xFF070B09.toInt())

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = true
            loadWithOverviewMode = true
            useWideViewPort = true
            setSupportZoom(false)
            mediaPlaybackRequiresUserGesture = false
        }

        val assetLoader = WebViewAssetLoader.Builder()
            .setDomain("appassets.androidplatform.net")
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.addJavascriptInterface(Bridge(), "FrankensteinBridge")
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                assetLoader.intercept(request.url)

            @Suppress("OverridingDeprecatedMember")
            override fun shouldInterceptRequest(view: WebView, url: String) =
                assetLoader.intercept(url)
        }

        webView.loadUrl("https://appassets.androidplatform.net/assets/index.html")
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        workers.shutdownNow()
        super.onDestroy()
    }

    inner class Bridge {
        @JavascriptInterface
        fun call(method: String, payload: String, callbackId: String) {
            workers.execute {
                val response = try {
                    JSONObject()
                        .put("ok", true)
                        .put("data", dispatch(method, JSONObject(payload)))
                } catch (e: Exception) {
                    JSONObject()
                        .put("ok", false)
                        .put("error", e.message ?: "неизвестная ошибка лаборатории")
                }
                val script = "window.FrankensteinCallback(" +
                    JSONObject.quote(callbackId) + ", " +
                    JSONObject.quote(response.toString()) + ")"
                mainHandler.post { webView.evaluateJavascript(script, null) }
            }
        }

        private fun dispatch(method: String, p: JSONObject): Any = when (method) {
            "health" -> JSONObject()
                .put("ok", true)
                .put("name", "Френкинштейн")
                .put("organs", 14)
                .put("uptime", ((System.currentTimeMillis() - bootTime) / 1000).toInt())
            "organs" -> JSONArray(assets.open("organs.json").bufferedReader().use { it.readText() })
            "organ" -> organ(p.optString("id", ""), p.optString("name", "Frank"))
            "qr" -> qr(p.optString("text", "Френкинштейн"))
            "markdown" -> JSONObject().put("html", markdown(p.optString("text", "")))
            "hash" -> hash(p.optString("text", ""), p.optString("algo", "sha256"))
            "creature" -> creature(p.optString("seed", ""))
            else -> throw IllegalArgumentException("орган не найден: $method")
        }

        private fun getText(url: String, timeoutMs: Int = 8000): String {
            val conn = URL(url).openConnection() as HttpURLConnection
            conn.connectTimeout = timeoutMs
            conn.readTimeout = timeoutMs
            conn.requestMethod = "GET"
            conn.instanceFollowRedirects = true
            conn.setRequestProperty("User-Agent", "Frankenstein-Lab/1.0 (Android)")
            return conn.inputStream.use { it.bufferedReader().readText() }
        }

        private fun organ(id: String, name: String): Any = when (id) {
            "cat" -> JSONArray(getText("https://api.thecatapi.com/v1/images/search")).optJSONObject(0) ?: JSONObject()
            "xkcd" -> JSONObject(getText("https://xkcd.com/info.0.json"))
            "chuck" -> JSONObject(getText("https://api.chucknorris.io/jokes/random"))
            "advice" -> JSONObject(getText("https://api.adviceslip.com/advice")).optJSONObject("slip") ?: JSONObject()
            "wiki" -> JSONObject(getText("https://en.wikipedia.org/api/rest_v1/page/random/summary"))
            "weather" -> JSONObject(getText("https://api.open-meteo.com/v1/forecast?latitude=43.24&longitude=76.89&current_weather=true"))
                .optJSONObject("current_weather") ?: JSONObject()
            "rates" -> JSONObject(getText("https://api.frankfurter.app/latest?from=USD")).optJSONObject("rates") ?: JSONObject()
            "agify" -> JSONObject(getText("https://api.agify.io/?name=" + URLEncoder.encode(name, "UTF-8")))
            else -> throw IllegalArgumentException("орган не найден: $id")
        }

        private fun qr(text: String): JSONObject {
            val hints = mapOf(
                EncodeHintType.MARGIN to 1,
                EncodeHintType.CHARACTER_SET to "UTF-8"
            )
            val bits = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 360, 360, hints)
            val bmp = Bitmap.createBitmap(360, 360, Bitmap.Config.ARGB_8888)
            for (x in 0 until 360) {
                for (y in 0 until 360) {
                    bmp.setPixel(x, y, if (bits[x, y]) 0xFF7CFF6B.toInt() else 0xFF07110A.toInt())
                }
            }
            val stream = ByteArrayOutputStream()
            bmp.compress(Bitmap.CompressFormat.PNG, 100, stream)
            val base64 = Base64.encodeToString(stream.toByteArray(), Base64.NO_WRAP)
            return JSONObject()
                .put("dataUrl", "data:image/png;base64,$base64")
                .put("text", text)
        }

        private fun markdown(src: String): String {
            var s = src
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&#39;")
            s = Regex("\\[([^\\]]+)\\]\\((https?://[^\\s)]+)\\)").replace(s) { m ->
                "<a href=\"${m.groupValues[2]}\">${m.groupValues[1]}</a>"
            }
            s = Regex("`([^`]+)`").replace(s) { "<code>${it.groupValues[1]}</code>" }
            s = Regex("\\*\\*([^*]+)\\*\\*").replace(s) { "<strong>${it.groupValues[1]}</strong>" }
            s = Regex("\\*([^*]+)\\*").replace(s) { "<em>${it.groupValues[1]}</em>" }
            val out = StringBuilder()
            for (line in s.lines()) {
                val heading = Regex("^(#{1,3})\\s+(.*)$").find(line)
                if (heading != null) {
                    val level = heading.groupValues[1].length
                    out.append("<h$level>${heading.groupValues[2]}</h$level>")
                } else if (line.isBlank()) {
                    out.append("<br/>")
                } else {
                    out.append("<p>$line</p>")
                }
            }
            return out.toString()
        }

        private fun hash(text: String, algo: String): JSONObject {
            val digest = MessageDigest.getInstance(algo).digest(text.toByteArray(Charsets.UTF_8))
            val hex = digest.joinToString("") { "%02x".format(it) }
            return JSONObject().put("algo", algo).put("hash", hex)
        }

        private fun seedNum(seed: String, salt: String, mod: Int): Int {
            val bytes = MessageDigest.getInstance("SHA-256")
                .digest((seed + "::" + salt).toByteArray(Charsets.UTF_8))
            val n = ByteBuffer.wrap(bytes).getInt(0)
            return (Integer.toUnsignedLong(n) % mod.toLong()).toInt()
        }

        private fun pick(arr: Array<String>, seed: String, salt: String): String =
            arr[seedNum(seed, salt, arr.size)]

        private fun makeName(seed: String): String {
            val first = pick(SYL_A, seed, "a") + pick(SYL_B, seed, "b")
            val second = pick(SYL_A, seed + "2", "a") + pick(SYL_B, seed + "2", "b")
            return "$first $second"
        }

        private fun creature(seedInput: String): JSONObject {
            val seed = seedInput.ifBlank {
                Random.nextBytes(12).joinToString("") { "%02x".format(it) }
            }
            val name = makeName(seed)
            val title = pick(TITLES, seed, "title")
            val diagnosis = pick(DIAGNOSES, seed, "diag")

            val pool = Executors.newFixedThreadPool(8)
            val tasks = listOf<Callable<Any?>>(
                Callable { JSONArray(getText("https://api.thecatapi.com/v1/images/search")).optJSONObject(0) },
                Callable { JSONObject(getText("https://xkcd.com/info.0.json")) },
                Callable { JSONObject(getText("https://api.chucknorris.io/jokes/random")) },
                Callable { JSONObject(getText("https://api.adviceslip.com/advice")).optJSONObject("slip") },
                Callable { JSONObject(getText("https://api.agify.io/?name=" + URLEncoder.encode(name.split(' ')[0], "UTF-8"))) },
                Callable { JSONObject(getText("https://en.wikipedia.org/api/rest_v1/page/random/summary")) },
                Callable { JSONObject(getText("https://api.open-meteo.com/v1/forecast?latitude=43.24&longitude=76.89&current_weather=true")).optJSONObject("current_weather") },
                Callable { JSONObject(getText("https://api.frankfurter.app/latest?from=USD")).optJSONObject("rates") }
            )
            val futures = pool.invokeAll(tasks, 9000, TimeUnit.MILLISECONDS)
            pool.shutdown()
            fun value(i: Int): JSONObject? = try {
                futures[i].get() as? JSONObject
            } catch (e: Exception) {
                null
            }

            val cat = value(0)
            val xkcd = value(1)
            val chuck = value(2)
            val advice = value(3)
            val agify = value(4)
            val wiki = value(5)
            val weather = value(6)
            val rates = value(7)

            val stats = JSONObject()
                .put("strength", seedNum(seed, "str", 101))
                .put("chaos", seedNum(seed, "chaos", 101))
                .put("cuteness", seedNum(seed, "cute", 101))
                .put("voltage", seedNum(seed, "volt", 101))
                .put("stench", seedNum(seed, "stench", 101))
                .put("wisdom", seedNum(seed, "wis", 101))

            val passport = JSONObject()
                .put("id", seed.take(8).uppercase())
                .put("name", name)
                .put("title", title)
                .put("born", Instant.now().toString())
                .put("owner", "лаборатория Френкинштейн")
                .toString()

            val wikiUrl = wiki?.optJSONObject("content_urls")?.optJSONObject("desktop")?.optString("page") ?: ""
            return JSONObject()
                .put("id", seed.take(8).uppercase())
                .put("name", name)
                .put("title", title)
                .put("diagnosis", diagnosis)
                .put("power", pick(POWERS, seed, "power"))
                .put("scar", pick(SCARS, seed, "scar"))
                .put("stats", stats)
                .put("image", cat?.optString("url")?.takeIf { it.isNotBlank() } ?: "https://cdn2.thecatapi.com/images/dhp.jpg")
                .put("xkcd", if (xkcd != null) JSONObject()
                    .put("title", xkcd.optString("safe_title"))
                    .put("img", xkcd.optString("img"))
                    .put("alt", xkcd.optString("alt")) else JSONObject.NULL)
                .put("joke", chuck?.optString("value") ?: JSONObject.NULL)
                .put("advice", advice?.optString("advice") ?: JSONObject.NULL)
                .put("age", if (agify != null && !agify.isNull("age")) agify.optInt("age") else JSONObject.NULL)
                .put("wiki", if (wiki != null) JSONObject()
                    .put("title", wiki.optString("title"))
                    .put("extract", wiki.optString("extract"))
                    .put("url", wikiUrl) else JSONObject.NULL)
                .put("weather", if (weather != null) JSONObject()
                    .put("temp", weather.optDouble("temperature"))
                    .put("wind", weather.optDouble("windspeed")) else JSONObject.NULL)
                .put("rates", if (rates != null) JSONObject()
                    .put("EUR", rates.optDouble("EUR"))
                    .put("KZT", if (rates.has("KZT")) rates.optDouble("KZT") else JSONObject.NULL) else JSONObject.NULL)
                .put("qr", qr(passport).optString("dataUrl"))
                .put("passport", passport)
                .put(
                    "voiceLine",
                    "Я — $name, $title. Моя сила ${stats.optInt("strength")}, хаос ${stats.optInt("chaos")}. " +
                        "Диагноз: $diagnosis. Не бойся, я почти дружелюбный."
                )
                .put("createdAt", Instant.now().toString())
        }

        companion object {
            private val SYL_A = arrayOf("Гром", "Щелк", "Мор", "Зуб", "Вольт", "Хруст", "Болт", "Клык", "Тряс", "Пыль", "Скр", "Гнил", "Электр", "Медн", "Буль", "Желез")
            private val SYL_B = arrayOf("озавр", "оглот", "енок", "имир", "атор", "ушка", "оморф", "игла", "абри", "уля", "ерос", "андер", "иван", "окот")
            private val TITLES = arrayOf("Сын Сварки", "Хранитель Ржавчины", "Осколок Лаборатории", "Призрак Провода", "Дядя Тока", "Монстр №13", "Сшитый из Пятницы")
            private val DIAGNOSES = arrayOf(
                "острый приступ любопытства", "задержка дыхания в покое", "несовместимость с понедельниками",
                "избыток напряжения", "вторичное просыпание", "синдром лишнего шестого чувства", "аллергия на порядок",
                "стадия пред-овчарки", "лунный сбой", "хроническое желание обниматься"
            )
            private val POWERS = arrayOf(
                "печатает любой текст в Comic Sans", "угадывает, кто включил свет", "говорит голосом Windows 98",
                "никогда не зовут на шашлык", "читается только в три ночи", "иногда предсказывает погоду по статике",
                "превращает кофе в экзистенциальный ужас", "знает, куда делись твои носки"
            )
            private val SCARS = arrayOf(
                "на шее от старого USB", "на лбу от forgotten commit", "на груди в форме пиццы",
                "на спине от CI pipeline", "на пальцах от grep -r", "на колене от rm -rf"
            )
        }
    }
}
