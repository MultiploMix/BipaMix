plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val syncWebAssets by tasks.registering(Copy::class) {
    from(rootProject.projectDir.parentFile) {
        include(
            "index.html",
            "v140-pro.css",
            "v140-qol.js",
            "android-bridge.js",
            "catalog-cloud.js",
            "color-cloud.js",
            "leitor-wasm.js",
            "barcode-detector-3.2.2.js",
            "html5-qrcode-2.3.8.min.js",
            "zxing_reader.wasm",
            "logo-multiplo-mix.png",
            "icon.svg",
            "manifest.webmanifest",
            "Catalogo_BipaMix_V94.json"
        )
    }
    into(layout.projectDirectory.dir("src/main/assets"))
}

tasks.named("preBuild") {
    dependsOn(syncWebAssets)
}

android {
    namespace = "com.multiplomix.bipamix"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.multiplomix.bipamix"
        minSdk = 24
        targetSdk = 35
        versionCode = 210
        versionName = "2.1.0-V143"
    }

    signingConfigs {
        create("release") {
            val ksPath = System.getenv("BIPAMIX_KEYSTORE_PATH")
            if (!ksPath.isNullOrBlank() && file(ksPath).exists()) {
                storeFile = file(ksPath)
                storePassword = System.getenv("BIPAMIX_KEYSTORE_PASS") ?: "bipamix2026"
                keyAlias = System.getenv("BIPAMIX_KEY_ALIAS") ?: "bipamix"
                keyPassword = System.getenv("BIPAMIX_KEY_PASS") ?: "bipamix2026"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            val ksPath = System.getenv("BIPAMIX_KEYSTORE_PATH")
            signingConfig = if (!ksPath.isNullOrBlank() && file(ksPath).exists()) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.webkit:webkit:1.12.1")

    // CameraX (hardware camera pipeline)
    val cameraxVersion = "1.4.1"
    implementation("androidx.camera:camera-core:$cameraxVersion")
    implementation("androidx.camera:camera-camera2:$cameraxVersion")
    implementation("androidx.camera:camera-lifecycle:$cameraxVersion")
    implementation("androidx.camera:camera-view:$cameraxVersion")

    // Google ML Kit Barcode Scanning (100% on-device, ultra-fast QR & EAN)
    implementation("com.google.mlkit:barcode-scanning:17.3.0")
}
