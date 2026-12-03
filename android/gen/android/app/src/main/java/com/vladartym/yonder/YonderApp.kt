package com.vladartym.yonder

import android.app.Application
import android.os.Build
import android.provider.Settings
import io.sentry.android.core.SentryAndroid

// Sentry starts here, not by itself (io.sentry.auto-init is false in AndroidManifest.xml), so that it can stay off on
// the test emulators of Google Play. They run the app on x86_64 with the model name of a phone, and their own graphics
// crash after the app closes, with no frame of the app (Sentry YONDER-1H, YONDER-1M, YONDER-1N). No real phone has an
// x86 CPU. A Chromebook (org.chromium.arc) has one, so it still sends.
class YonderApp : Application() {
  override fun onCreate() {
    super.onCreate()
    val testLab = Settings.System.getString(contentResolver, "firebase.test.lab") == "true"
    val emulator = Build.SUPPORTED_ABIS.firstOrNull()?.startsWith("x86") == true &&
      !packageManager.hasSystemFeature("org.chromium.arc")
    if (!testLab && !emulator) SentryAndroid.init(this)
  }
}
