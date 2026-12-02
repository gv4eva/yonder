package com.vladartym.yonder

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

// The self update of the APK copy (storeUpdate and installStore in src/front.ts). The app downloads the new APK
// and gives it to the package installer of Android, so the tester never opens GitHub in the browser.
// Android installs only an APK with the same signature, so a bad download cannot replace the app.
// `silent`: from Android 12, an app that updates itself installs with no dialog (setRequireUserAction), once the
// user allowed Yonder to install apps. The page asks for it only in the background, because the install ends the app.
// A tap on Update shows the dialog of Android, which has Open at the end.
// `report` gets the percent of the download, -1 for a failure (the page then opens the APK link), and -2 for a cancel.
// The permissions are only in the APK (src/apk/AndroidManifest.xml): Google Play forbids an app that updates itself.
class Updater(private val activity: Activity, private val report: (Int) -> Unit) {
  private val action = "${activity.packageName}.APK_STATUS"

  init {
    // The APK of the version that runs now is no longer needed.
    @Suppress("DEPRECATION")
    File(activity.cacheDir, "Yonder-${activity.packageManager.getPackageInfo(activity.packageName, 0).versionName}.apk").delete()
    ContextCompat.registerReceiver(activity, object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) {
        when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
          PackageInstaller.STATUS_PENDING_USER_ACTION -> {
            @Suppress("DEPRECATION")
            val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return report(-1)
            try {
              activity.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (e: Exception) {
              Log.e("Yonder", "The install dialog did not open: $e")
              report(-1)
            }
          }
          // Android ends the app for the install, so a success comes only in rare cases.
          PackageInstaller.STATUS_SUCCESS -> report(100)
          // The first tap asks to allow Yonder to install apps, and Android then drops the install. The install
          // starts again once, when the user allowed it.
          PackageInstaller.STATUS_FAILURE_ABORTED -> {
            val url = retry
            retry = null
            if (url != null && allowed()) install(url, false)
            else report(-2)
          }
          else -> {
            Log.e("Yonder", "The update did not install: $status ${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
            report(-1)
          }
        }
      }
    }, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
  }

  private fun allowed() = Build.VERSION.SDK_INT < 26 || activity.packageManager.canRequestPackageInstalls()

  fun silent() = Build.VERSION.SDK_INT >= 31 && allowed()

  // The download while the app is open. Android freezes an app in the background a few seconds after it leaves,
  // which stops a download (SocketException), so the background install only takes the file that is here.
  fun fetch(url: String) = start(false) { download(url) }

  fun install(url: String, silent: Boolean) = start(true) {
    // Only an install that needs the permission tries again, so a cancel of the dialog of Android stays a cancel.
    retry = if (silent || allowed()) null else url
    commit(download(url), silent)
  }

  // The URL of the install that a tap started, for one more try after the permission (STATUS_FAILURE_ABORTED).
  @Volatile private var retry: String? = null

  // One job at a time: an install waits for the download that runs, and then finds its file.
  private var job: Thread? = null

  private fun start(tell: Boolean, work: () -> Unit) = synchronized(this) {
    val before = job
    job = thread {
      before?.join()
      try {
        work()
      } catch (e: Exception) {
        Log.e("Yonder", "The update did not download or install: $e")
        if (tell) report(-1)
      }
    }
  }

  // The APK of url in the cache, downloaded once. download.yonder.so sends it on to GitHub, and HttpURLConnection
  // follows each https redirect.
  private fun download(url: String): File {
    val file = File(activity.cacheDir, url.substringAfterLast('/'))
    if (file.exists()) return file.also { report(99) }
    activity.cacheDir.listFiles { f -> f.name.startsWith("Yonder-") }?.forEach { it.delete() }
    val part = File(file.path + ".part")
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.connectTimeout = 15_000
    conn.readTimeout = 30_000
    if (conn.responseCode != 200) throw Exception("HTTP ${conn.responseCode}")
    val total = conn.contentLengthLong
    conn.inputStream.use { input ->
      part.outputStream().use { out ->
        val buffer = ByteArray(64 * 1024)
        var done = 0L
        var shown = -1
        while (true) {
          val n = input.read(buffer)
          if (n < 0) break
          out.write(buffer, 0, n)
          done += n
          val percent = if (total > 0) (done * 99 / total).toInt() else 0
          if (percent != shown) report(percent).also { shown = percent }
        }
      }
    }
    if (total > 0 && part.length() != total) throw Exception("${part.length()} of $total bytes")
    part.renameTo(file)
    return file
  }

  private fun commit(file: File, silent: Boolean) {
    val installer = activity.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setSize(file.length())
    if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(
      if (silent) PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED else PackageInstaller.SessionParams.USER_ACTION_REQUIRED
    )
    val id = installer.createSession(params)
    try {
      installer.openSession(id).use { session ->
        file.inputStream().use { input ->
          session.openWrite("yonder.apk", 0, file.length()).use { out ->
            input.copyTo(out)
            session.fsync(out)
          }
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
        val status = PendingIntent.getBroadcast(activity, id, Intent(action).setPackage(activity.packageName), flags)
        session.commit(status.intentSender)
      }
    } catch (e: Exception) {
      runCatching { installer.abandonSession(id) }
      throw e
    }
  }
}
