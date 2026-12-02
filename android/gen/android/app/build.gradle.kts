import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("rust")
}

val tauriProperties = Properties().apply {
    val propFile = file("tauri.properties")
    if (propFile.exists()) {
        propFile.inputStream().use { load(it) }
    }
}

// The upload key for Google Play. Google re-signs the app with its own key.
val uploadProperties = Properties().apply {
    val propFile = file("${System.getProperty("user.home")}/.config/yonder/android-upload.properties")
    if (propFile.exists()) {
        propFile.inputStream().use { load(it) }
    }
}

android {
    compileSdk = 37
    namespace = "com.vladartym.yonder"
    defaultConfig {
        manifestPlaceholders["usesCleartextTraffic"] = "false"
        // The DSN of Sentry, from SENTRY_DSN at build time. Only the official builds have it. Empty turns Sentry off.
        manifestPlaceholders["sentryDsn"] = System.getenv("SENTRY_DSN") ?: ""
        // The package name of the Play app (so.yonder). The Kotlin code keeps the package com.vladartym.yonder of the
        // identifier in tauri.conf.json, where Tauri writes its generated files.
        applicationId = "so.yonder"
        minSdk = 24
        targetSdk = 37
        versionCode = tauriProperties.getProperty("tauri.android.versionCode", "1").toInt()
        versionName = tauriProperties.getProperty("tauri.android.versionName", "1.0")
    }
    signingConfigs {
        if (uploadProperties.containsKey("storeFile")) {
            create("upload") {
                storeFile = file(uploadProperties.getProperty("storeFile"))
                storePassword = uploadProperties.getProperty("storePassword")
                keyAlias = uploadProperties.getProperty("keyAlias")
                keyPassword = uploadProperties.getProperty("keyPassword")
            }
        }
    }
    buildTypes {
        getByName("debug") {
            manifestPlaceholders["usesCleartextTraffic"] = "true"
            manifestPlaceholders["sentryDsn"] = "" // A debug build sends no crashes.
            isDebuggable = true
            isJniDebuggable = true
            isMinifyEnabled = false
            packaging {
                jniLibs.keepDebugSymbols.add("*/arm64-v8a/*.so")
                jniLibs.keepDebugSymbols.add("*/armeabi-v7a/*.so")
                jniLibs.keepDebugSymbols.add("*/x86/*.so")
                jniLibs.keepDebugSymbols.add("*/x86_64/*.so")
            }
        }
        getByName("release") {
            signingConfigs.findByName("upload")?.let { signingConfig = it }
            optimization {
               enable = true
            }
            proguardFiles(
                *fileTree(".") {
                  include("**/*.pro")
                  exclude("build/**")
                }.files.toTypedArray()
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
    buildFeatures {
        buildConfig = true
    }
    // The APK of the testers updates itself (Updater.kt). android/release.ts sets YONDER_APK. The Play build has no
    // such permission, because Google Play forbids an app that updates itself.
    if (System.getenv("YONDER_APK") == "1") sourceSets.getByName("release").manifest.srcFile("src/apk/AndroidManifest.xml")
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_1_8
    }
}

rust {
    rootDirRel = "../../../"
}

dependencies {
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.lifecycle:lifecycle-process:2.10.0")
    // The crashes of the Kotlin code and of the native code go to Sentry. It starts by itself from the io.sentry.dsn of
    // AndroidManifest.xml, which is empty (off) with no SENTRY_DSN. See "Crash reports" in docs/wiki/install.md.
    implementation("io.sentry:sentry-android:8.60.0")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.1.4")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.5.0")
}

apply(from = file("tauri.build.gradle.kts"))
