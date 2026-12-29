import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val localProps = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

val googleWebClientId: String = (
    System.getenv("IV300_GOOGLE_WEB_CLIENT_ID")
        ?: localProps.getProperty("IV300_GOOGLE_WEB_CLIENT_ID")
        ?: ""
    ).trim()

val releaseStorePath: String? = (
    System.getenv("IV300_KEYSTORE_PATH")
        ?: keystoreProps.getProperty("storeFile")
    )?.takeIf { it.isNotBlank() }
val releaseStorePassword: String? = (
    System.getenv("IV300_STORE_PASS")
        ?: keystoreProps.getProperty("storePassword")
    )?.takeIf { it.isNotBlank() }
val releaseKeyAlias: String? = (
    System.getenv("IV300_KEY_ALIAS")
        ?: keystoreProps.getProperty("keyAlias")
    )?.takeIf { it.isNotBlank() }
val releaseKeyPassword: String? = (
    System.getenv("IV300_KEY_PASS")
        ?: keystoreProps.getProperty("keyPassword")
    )?.takeIf { it.isNotBlank() }

val hasReleaseSigning = releaseStorePath != null &&
    file(releaseStorePath).exists() &&
    releaseStorePassword != null &&
    releaseKeyAlias != null &&
    releaseKeyPassword != null

android {
    namespace = "com.iv300.converter"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.iv300.converter"
        minSdk = 24
        targetSdk = 36
        versionCode = 10
        versionName = "2.7.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        resValue("string", "google_web_client_id", googleWebClientId.replace("\"", "\\\""))
    }

    bundle {
        language {
            enableSplit = true
        }
        density {
            enableSplit = true
        }
        abi {
            enableSplit = true
        }
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file(releaseStorePath!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        jniLibs {
            // Keep 16KB-aligned FFmpeg native libraries uncompressed for direct mmap loading (Android 15/16)
            useLegacyPackaging = false
        }
    }

    androidResources {
        noCompress += listOf("ttc", "ttf", "otf", "wav")
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.documentfile:documentfile:1.0.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.recyclerview:recyclerview:1.3.2")
    implementation("androidx.datastore:datastore-preferences:1.1.1")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("com.google.android.material:material:1.14.0")
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    // Full-GPL FFmpeg + FFprobe native runtime (NDK r27d, 16KB page-size compatible, all 4 ABIs)
    implementation("io.github.jamaismagic.ffmpeg:ffmpeg-kit-main-full-gpl-16kb:6.1.4")

    testImplementation("junit:junit:4.13.2")
}
