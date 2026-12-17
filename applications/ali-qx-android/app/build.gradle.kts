plugins {
    id("com.android.application")
}

val repositoryRoot = rootProject.projectDir.resolve("../..").canonicalFile
val syncQxCoreAssets = tasks.register<Exec>("syncQxCoreAssets") {
    val script = rootProject.projectDir.resolve("scripts/sync-qx-core-assets.mjs")
    val source = repositoryRoot.resolve("engine/qx-core/src")
    val destination = project.layout.projectDirectory.dir("src/main/assets/qx-core").asFile
    inputs.dir(source)
    inputs.file(script)
    inputs.file(rootProject.projectDir.resolve("engine-compat/browser-crypto.js"))
    outputs.dir(destination)
    workingDir(repositoryRoot)
    commandLine("node", script.absolutePath, repositoryRoot.absolutePath, destination.absolutePath)
}

tasks.named("preBuild").configure {
    dependsOn(syncQxCoreAssets)
}

android {
    namespace = "com.ali.qx"
    compileSdk = 37
    defaultConfig {
        applicationId = "com.ali.qx"
        minSdk = 26
        targetSdk = 35
        versionCode = 2
        versionName = "1.1.0"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        release { isMinifyEnabled = false }
    }
}
