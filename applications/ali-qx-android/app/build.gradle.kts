plugins {
    id("com.android.application")
}

dependencies {
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}

val repositoryRoot = rootProject.projectDir.resolve("../..").canonicalFile
val qxCoreModules = listOf(
    "action-registry.js",
    "command-registry.js",
    "completion.js",
    "creation-definitions.js",
    "geometric-ast-adapter.js",
    "geometric-symbols.js",
    "integration-definitions.js",
    "lexer.js",
    "parser.js",
    "project-model.js",
    "project-lifecycle-language.js",
    "qir.js",
    "security-definitions.js",
    "semantic-analyzer.js",
    "ui-component-registry.js",
    "ui-component-runtime.js",
    "unicode-data.js",
    "unicode.js",
    "vm.js"
)

val syncQxCoreAssets = tasks.register("syncQxCoreAssets") {
    val sourceDirectory = repositoryRoot.resolve("engine/qx-core/src")
    val destinationDirectory = project.layout.projectDirectory.dir("src/main/assets/qx-core").asFile
    val browserCrypto = rootProject.projectDir.resolve("engine-compat/browser-crypto.js")
    inputs.dir(sourceDirectory)
    inputs.file(browserCrypto)
    outputs.dir(destinationDirectory)

    doLast {
        destinationDirectory.mkdirs()
        val copiedModules = mutableListOf<Map<String, Any>>()
        qxCoreModules.forEach { moduleName ->
            val sourceFile = sourceDirectory.resolve(moduleName)
            check(sourceFile.isFile) { "Required QX Core module is missing: " + moduleName }
            var content = sourceFile.readText(Charsets.UTF_8)
            if (moduleName == "ui-component-registry.js" || moduleName == "project-model.js") {
                val nodeImport = "from \"node:crypto\""
                check(content.contains(nodeImport)) { "QX Core crypto contract changed; review browser adapter: " + moduleName }
                content = content.replace(nodeImport, "from \"./browser-crypto.js\"")
            }
            check(!Regex("from\\s+[\"']node:").containsMatchIn(content)) {
                "Unexpected Node-only import in Android QX runtime module: " + moduleName
            }
            destinationDirectory.resolve(moduleName).writeText(content, Charsets.UTF_8)
            copiedModules.add(mapOf(
                "name" to moduleName,
                "bytes" to content.toByteArray(Charsets.UTF_8).size,
                "source" to "engine/qx-core/src/" + moduleName
            ))
        }
        destinationDirectory.resolve("browser-crypto.js").writeText(
            browserCrypto.readText(Charsets.UTF_8), Charsets.UTF_8
        )

        val sourceCommit = System.getenv("GITHUB_SHA") ?: runCatching {
            val process = ProcessBuilder("git", "rev-parse", "HEAD")
                .directory(repositoryRoot)
                .redirectErrorStream(true)
                .start()
            val output = process.inputStream.bufferedReader().readText().trim()
            if (process.waitFor() == 0 && output.matches(Regex("[0-9a-f]{40}"))) output else "local-unrecorded"
        }.getOrDefault("local-unrecorded")
        val manifest = mapOf(
            "schemaVersion" to 1,
            "enginePackage" to "@ali-qx/core",
            "engineVersion" to "0.1.0",
            "sourceCommit" to sourceCommit,
            "runtime" to "Android WebView local assets",
            "compatibility" to "QX Core project-model and UI registry SHA-256 imports use the bundled synchronous browser adapter",
            "modules" to copiedModules
        )
        val manifestJson = groovy.json.JsonOutput.toJson(manifest)
        destinationDirectory.resolve("engine-manifest.json").writeText(
            groovy.json.JsonOutput.prettyPrint(manifestJson) + "\n", Charsets.UTF_8
        )
        destinationDirectory.resolve("engine-manifest.js").writeText(
            "export const ENGINE_MANIFEST = Object.freeze(" + manifestJson + ");\n",
            Charsets.UTF_8
        )
        logger.lifecycle("Synchronized " + copiedModules.size + " QX Core modules from " + sourceCommit)
    }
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
