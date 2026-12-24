plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val releaseStoreFile = System.getenv("JERRY_ANDROID_KEYSTORE_FILE")
val releaseStorePassword = System.getenv("JERRY_ANDROID_STORE_PASSWORD")
val releaseKeyAlias = System.getenv("JERRY_ANDROID_KEY_ALIAS")
val releaseKeyPassword = System.getenv("JERRY_ANDROID_KEY_PASSWORD")
val hasReleaseSigning = listOf(releaseStoreFile, releaseStorePassword, releaseKeyAlias, releaseKeyPassword)
    .all { !it.isNullOrBlank() && !it.contains("placeholder", ignoreCase = true) }

// Lint and test tasks may inspect release variants but do not produce a distributable
// release APK. Require owner-controlled signing only for tasks that create/install
// release artifacts; never make debug verification depend on private signing material.
val releaseArtifactTaskNames = setOf(
    "assembleRelease",
    "bundleRelease",
    "packageRelease",
    "installRelease",
    "installReleaseAndroidTest"
)
val releaseArtifactRequested = gradle.startParameter.taskNames.any {
    it.substringAfterLast(":") in releaseArtifactTaskNames
}
if (releaseArtifactRequested && !hasReleaseSigning) {
    throw GradleException("Release APK builds require the owner-controlled release keystore and signing credentials.")
}
if (releaseArtifactRequested && !file(releaseStoreFile!!).isFile) {
    throw GradleException("The configured Jerry Android release keystore file does not exist.")
}

android {
    namespace = "com.projectjerry.android"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.projectjerry.android"
        minSdk = 29
        targetSdk = 35
        versionCode = 3
        versionName = "2.12.4-native-shell"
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
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:core:1.6.1")
    androidTestImplementation("androidx.test.uiautomator:uiautomator:2.3.0")
}
