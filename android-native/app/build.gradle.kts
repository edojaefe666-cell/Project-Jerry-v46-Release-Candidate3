import java.net.URI

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val releaseStoreFile = System.getenv("JERRY_ANDROID_KEYSTORE_FILE")
val releaseStorePassword = System.getenv("JERRY_ANDROID_STORE_PASSWORD")
val releaseKeyAlias = System.getenv("JERRY_ANDROID_KEY_ALIAS")
val releaseKeyPassword = System.getenv("JERRY_ANDROID_KEY_PASSWORD")
// Public recovery verification material only; the server private key never enters Android builds.
val recoveryPublicKeyDerBase64 = System.getenv("JERRY_ANDROID_RECOVERY_PUBLIC_KEY_DER_BASE64")?.trim().orEmpty()
val recoveryKeyId = System.getenv("JERRY_ANDROID_RECOVERY_KEY_ID")?.trim().orEmpty()
val recoveryIssuer = System.getenv("JERRY_ANDROID_RECOVERY_ISSUER")?.trim().orEmpty()
val recoveryPinConfigured = listOf(recoveryPublicKeyDerBase64, recoveryKeyId, recoveryIssuer).all { it.isNotEmpty() }
val recoveryPinAbsent = listOf(recoveryPublicKeyDerBase64, recoveryKeyId, recoveryIssuer).all { it.isEmpty() }
require(recoveryPinConfigured || recoveryPinAbsent) { "Android recovery public-key pin must be supplied as a complete set." }
require(recoveryPublicKeyDerBase64.isEmpty() || recoveryPublicKeyDerBase64.matches(Regex("[A-Za-z0-9+/]+={0,2}"))) { "Android recovery public key must be base64 DER." }
require(recoveryKeyId.isEmpty() || recoveryKeyId.matches(Regex("[A-Za-z0-9_-]{1,64}"))) { "Android recovery key ID is invalid." }
require(recoveryIssuer.isEmpty() || recoveryIssuer.matches(Regex("https://[A-Za-z0-9.-]+(?::[0-9]{1,5})?(?:/[A-Za-z0-9._~/-]*)?"))) { "Android recovery issuer must be a clean HTTPS origin/path." }
val hasReleaseSigning = listOf(releaseStoreFile, releaseStorePassword, releaseKeyAlias, releaseKeyPassword)
    .all { !it.isNullOrBlank() && !it.contains("placeholder", ignoreCase = true) }

val configuredBackendOrigin = (System.getenv("JERRY_BACKEND_ORIGIN")
    ?: System.getenv("VITE_API_BASE_URL")
    ?: "").trim().trimEnd('/')
if (configuredBackendOrigin.isNotEmpty()) {
    val backendUri = URI(configuredBackendOrigin)
    require(
        backendUri.scheme == "https" && !backendUri.host.isNullOrBlank() &&
            backendUri.userInfo == null &&
            (backendUri.path.isNullOrEmpty() || backendUri.path == "/") &&
            backendUri.query == null && backendUri.fragment == null
    ) { "JERRY_BACKEND_ORIGIN must be a clean HTTPS origin." }
}

android {
    namespace = "com.projectjerry.android"
    compileSdk = 35

    buildFeatures { buildConfig = true }

    defaultConfig {
        buildConfigField("String", "BACKEND_ORIGIN", "\"$configuredBackendOrigin\"")
        buildConfigField("String", "JERRY_RECOVERY_PUBLIC_KEY_DER_BASE64", "\"$recoveryPublicKeyDerBase64\"")
        buildConfigField("String", "JERRY_RECOVERY_KEY_ID", "\"$recoveryKeyId\"")
        buildConfigField("String", "JERRY_RECOVERY_ISSUER", "\"$recoveryIssuer\"")
        applicationId = "com.projectjerry.android"
        minSdk = 29
        targetSdk = 35
        versionCode = 2
        versionName = "2.12.3-native-shell"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    signingConfigs {
        if (hasReleaseSigning) {
            create("connectedRelease") {
                storeFile = file(releaseStoreFile!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        getByName("release") {
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("connectedRelease")
            }
        }
    }

    testOptions { unitTests.isReturnDefaultValues = true }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation("com.google.android.material:material:1.12.0")

    // Native incoming VoIP client; no outbound calling APIs are enabled by Jerry's backend.
    implementation("com.twilio:voice-android:6.10.6")
    implementation(platform("com.google.firebase:firebase-bom:35.2.0"))
    implementation("com.google.firebase:firebase-messaging")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:core:1.6.1")
}
