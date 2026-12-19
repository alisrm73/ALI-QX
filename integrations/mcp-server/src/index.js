import {
  authorizeProjectRepair,
  createProjectDiagnostic,
  createProjectRepairApprovalChallenge,
  createProjectRepairChangeSetDigest,
  createProjectRepairProposal,
  executeProjectRepair,
  runProjectSmartTestRunner,
  serializeProjectRepairApprovalChallenge,
  setProjectWorkspaceApproval,
  assertProjectApproved,
  createProjectDraft,
  reviseProjectDraft,
  submitProjectForReview,
  approveProjectDraft,
  parse,
  analyze,
  lowerToQIR,
  runQIR,
  createDefaultUILock
} from "../../../engine/qx-core/src/index.js";

const SERVER_NAME = "ali-qx-mcp-bridge";
const SERVER_VERSION = "0.1.0";
const MAX_TOOL_INPUT_BYTES = 2 * 1024 * 1024;
const MAX_PROVIDERS = 32;
const MAX_PROJECTS = 200;
const MAX_CHANGES = 20;
const MAX_CHANGE_BYTES = 10 * 1024 * 1024;

const TOOL_DEFINITIONS = Object.freeze([
  {
    name: "qx_language_execute",
    description: "Parse, semantically analyze, lower, and execute bounded QX source locally in the QX VM. No external providers, network access, or file writes are supplied.",
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string", minLength: 1, maxLength: 100000 }
      },
      required: ["source"],
      additionalProperties: false
    }
  },
  {
    name: "qx_project_draft_create",
    description: "Create a new QX Core project draft or revise an existing manifest. Returns the authoritative QX Core manifest; does not write files.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string", minLength: 1, maxLength: 128 },
        target: { type: "string", enum: ["web","android"] },
        title: { type: "string", minLength: 1, maxLength: 120 },
        description: { type: "string", minLength: 1, maxLength: 4000 },
        requirements: { type: "array", maxItems: 200, items: { type: "string", minLength: 1, maxLength: 4000 } },
        pages: {
          type: "array", maxItems: 100,
          items: {
            type: "object",
            properties: {
              id: { type: "string", minLength: 1, maxLength: 64 },
              title: { type: "string", minLength: 1, maxLength: 120 },
              description: { type: "string", maxLength: 4000 }
            },
            required: ["id","title"],
            additionalProperties: false
          }
        },
        existingProject: { type: "object" }
      },
      required: ["projectId","target","title","description","requirements","pages"],
      additionalProperties: false
    }
  },
  {
    name: "qx_project_review_submit",
    description: "Submit a QX Core project draft for review and return the authoritative reviewed manifest and diagnostics. Does not write files.",
    inputSchema: {
      type: "object",
      properties: { project: { type: "object" } },
      required: ["project"],
      additionalProperties: false
    }
  },
  {
    name: "qx_project_approve",
    description: "Approve the exact QX Core project revision after the app has obtained explicit user confirmation for its digest. Does not write files.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "object" },
        approvedDigest: { type: "string", minLength: 1, maxLength: 80 }
      },
      required: ["project","approvedDigest"],
      additionalProperties: false
    }
  },
  {
    name: "qx_project_manifest_validate",
    description: "Validate a stored QX Core project manifest and its digest using the authoritative QX Core transition checks. Does not write files.",
    inputSchema: {
      type: "object",
      properties: { project: { type: "object" } },
      required: ["project"],
      additionalProperties: false
    }
  },
  {
    name: "qx_android_toolchain_probe",
    description: "Inspect the local Termux Android build toolchain without installing, deleting, updating, or changing tools. Reports missing and incompatible requirements.",
    inputSchema: {
      type: "object",
      properties: {
        providerId: { type: "string", minLength: 1, maxLength: 80 },
        requireNdk: { type: "boolean" }
      },
      required: ["providerId"],
      additionalProperties: false
    }
  },
  {
    name: "qx_android_build_debug_start",
    description: "Start an asynchronous Debug APK build for an already approved Android project using the local Termux provider.",
    inputSchema: {
      type: "object",
      properties: {
        providerId: { type: "string", minLength: 1, maxLength: 80 },
        projectId: { type: "string", minLength: 1, maxLength: 128 },
        expectedProjectDigest: { type: "string", minLength: 64, maxLength: 80 }
      },
      required: ["providerId", "projectId", "expectedProjectDigest"],
      additionalProperties: false
    }
  },
  {
    name: "qx_android_build_debug_latest",
    description: "Read the most recent local Android Debug APK build job for an approved project, if one exists.",
    inputSchema: {
      type: "object",
      properties: {
        providerId: { type: "string", minLength: 1, maxLength: 80 },
        projectId: { type: "string", minLength: 1, maxLength: 128 }
      },
      required: ["providerId", "projectId"],
      additionalProperties: false
    }
  },
  {
    name: "qx_android_build_debug_status",
    description: "Read the status and verified artifact metadata for an asynchronous local Android Debug APK build.",
    inputSchema: {
      type: "object",
      properties: {
        providerId: { type: "string", minLength: 1, maxLength: 80 },
        projectId: { type: "string", minLength: 1, maxLength: 128 },
        jobId: { type: "string", minLength: 36, maxLength: 36 }
      },
      required: ["providerId", "projectId", "jobId"],
      additionalProperties: false
    }
  },
  {
    name: "qx_android_build_debug_artifact_transfer",
    description: "Transfer one previously built, signature-verified Android APK from the local Termux job store into ALI-QX private app storage. Does not start or install a build.",
    inputSchema: {
      type: "object",
      properties: {
        providerId: { type: "string", minLength: 1, maxLength: 80 },
        projectId: { type: "string", minLength: 1, maxLength: 128 },
        jobId: { type: "string", minLength: 36, maxLength: 36 },
        expectedProjectDigest: { type: "string", minLength: 71, maxLength: 71 },
        expectedArtifactSha256: { type: "string", minLength: 64, maxLength: 64 },
        expectedArtifactSize: { type: "integer", minimum: 1, maximum: 157286400 }
      },
      required: ["providerId", "projectId", "jobId", "expectedProjectDigest",
        "expectedArtifactSha256", "expectedArtifactSize"],
      additionalProperties: false
    }
  },
  {
    name: "qx_environment_list",
    description: "List registered optional environment providers and their declared capabilities.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false }
  },
  {
    name: "qx_project_list",
    description: "List projects exposed by one explicitly selected environment provider.",
    inputSchema: {
      type: "object",
      properties: { providerId: { type: "string", minLength: 1, maxLength: 80 } },
      required: ["providerId"],
      additionalProperties: false
    }
  },
  {
    name: "qx_project_select",
    description: "Validate one project through an explicitly named environment provider; no selection is persisted between requests.",
    inputSchema: {
      type: "object",
      properties: {
        providerId: { type: "string", minLength: 1, maxLength: 80 },
        projectId: { type: "string", minLength: 1, maxLength: 128 }
      },
      required: ["providerId", "projectId"],
      additionalProperties: false
    }
  },
  {
    name: "qx_project_diagnose",
    description: "Normalize an existing QX error into a bounded evidence-based project diagnostic; does not scan or change files.",
    inputSchema: {
      type: "object",
      properties: {
        message: { type: "string", minLength: 1, maxLength: 4000 },
        errorName: { type: "string", maxLength: 120 },
        code: { type: "string", maxLength: 120 },
        phase: { type: "string", enum: ["lexer","parser","semantic","qir","vm","web_backend","integration","test","workspace","build","unknown"] },
        source: { type: "string", minLength: 1, maxLength: 120 },
        certainty: { type: "string", enum: ["confirmed","potential","insufficient_information"] },
        severity: { type: "string", enum: ["error","warning","info"] },
        filePath: { type: "string", maxLength: 1024 },
        artifactId: { type: "string", maxLength: 128 }
      },
      required: ["message","phase","source","certainty"],
      additionalProperties: false
    }
  },
  {
    name: "qx_repair_propose",
    description: "Create a review-only QX repair proposal for an explicitly identified approved project. Never writes files.",
    inputSchema: {
      type: "object",
      properties: {
        providerId: { type: "string", minLength: 1, maxLength: 80 },
        projectId: { type: "string", minLength: 1, maxLength: 128 },
        diagnostic: { type: "object" },
        basis: { type: "string", minLength: 1, maxLength: 1500 },
        risk: { type: "string", enum: ["low","medium","high"] },
        changes: {
          type: "array", minItems: 1, maxItems: 20,
          items: {
            type: "object",
            properties: {
              filePath: { type: "string", minLength: 1, maxLength: 1024 },
              scope: { type: "string", minLength: 1, maxLength: 500 },
              rationale: { type: "string", minLength: 1, maxLength: 1000 },
              lineRange: {
                type: "object",
                properties: {
                  startLine: { type: "integer", minimum: 1 },
                  endLine: { type: "integer", minimum: 1 }
                },
                required: ["startLine","endLine"],
                additionalProperties: false
              }
            },
            required: ["filePath","scope","rationale"],
            additionalProperties: false
          }
        },
        tests: {
          type: "array", minItems: 1, maxItems: 30,
          items: {
            type: "object",
            properties: {
              name: { type: "string", minLength: 1, maxLength: 160 },
              purpose: { type: "string", minLength: 1, maxLength: 1000 }
            },
            required: ["name","purpose"],
            additionalProperties: false
          }
        }
      },
      required: ["providerId","projectId","diagnostic","basis","changes","tests"],
      additionalProperties: false
    }
  },
  {
    name: "qx_repair_preview",
    description: "Validate and display the exact proposed file changes and their change-set digest without writing files or requesting approval.",
    inputSchema: {
      type: "object",
      properties: {
        providerId: { type: "string", minLength: 1, maxLength: 80 },
        projectId: { type: "string", minLength: 1, maxLength: 128 },
        proposal: { type: "object" },
        changes: {
          type: "array", minItems: 1, maxItems: 20,
          items: {
            type: "object",
            properties: {
              relativePath: { type: "string", minLength: 1, maxLength: 1024 },
              mode: { type: "string", enum: ["create","replace"] },
              content: { type: "string" },
              expectedContentDigest: { type: ["string","null"] }
            },
            required: ["relativePath","mode","content","expectedContentDigest"],
            additionalProperties: false
          }
        }
      },
      required: ["providerId","projectId","proposal","changes"],
      additionalProperties: false
    }
  },
  {
    name: "qx_smart_test",
    description: "Run the existing QX smart test runner using trusted test executors supplied by the explicitly identified environment provider.",
    inputSchema: {
      type: "object",
      properties: {
        providerId: { type: "string", minLength: 1, maxLength: 80 },
        projectId: { type: "string", minLength: 1, maxLength: 128 },
        scope: { type: "string", enum: ["all","affected"] },
        fileDigests: { type: "object", additionalProperties: { type: "string" } },
        timeoutMs: { type: "integer", minimum: 1, maximum: 300000 }
      },
      required: ["providerId","projectId"],
      additionalProperties: false
    }
  },
  {
    name: "qx_repair_execute",
    description: "Request trusted-host human approval for the exact proposed changes, then authorize and execute once through QX Core. Fails closed if no trusted approval host is configured.",
    inputSchema: {
      type: "object",
      properties: {
        providerId: { type: "string", minLength: 1, maxLength: 80 },
        projectId: { type: "string", minLength: 1, maxLength: 128 },
        proposal: { type: "object" },
        changes: {
          type: "array", minItems: 1, maxItems: 20,
          items: {
            type: "object",
            properties: {
              relativePath: { type: "string", minLength: 1, maxLength: 1024 },
              mode: { type: "string", enum: ["create","replace"] },
              content: { type: "string" },
              expectedContentDigest: { type: ["string","null"] }
            },
            required: ["relativePath","mode","content","expectedContentDigest"],
            additionalProperties: false
          }
        }
      },
      required: ["providerId","projectId","proposal","changes"],
      additionalProperties: false
    }
  }
]);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const reason = signal.reason;
    fail(reason?.code === "QX_MCP_REQUEST_DEADLINE_EXCEEDED"
      ? "QX_MCP_REQUEST_DEADLINE_EXCEEDED" : "QX_MCP_REQUEST_CANCELLED",
    reason?.message ?? "MCP tool request was cancelled");
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" &&
    !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function boundedText(value, field, max = 1000) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > max) {
    fail("QX_MCP_INPUT_INVALID", field + " must be a non-empty string of at most " + max + " characters");
  }
  return value.trim();
}

function safeJsonSize(value) {
  let encoded;
  try { encoded = JSON.stringify(value); } catch { fail("QX_MCP_INPUT_INVALID", "Tool arguments must be JSON data"); }
  if (Buffer.byteLength(encoded, "utf8") > MAX_TOOL_INPUT_BYTES) {
    fail("QX_MCP_INPUT_TOO_LARGE", "Tool arguments exceed the 2 MiB limit");
  }
}

function normalizeProvider(provider) {
  if (!isPlainObject(provider) ||
      typeof provider.id !== "string" || !/^[a-z][a-z0-9._-]{0,79}$/.test(provider.id) ||
      typeof provider.name !== "string" || provider.name.length < 1 || provider.name.length > 120 ||
      !Array.isArray(provider.capabilities) || provider.capabilities.length > 32 ||
      provider.capabilities.some(item => typeof item !== "string" || !/^[a-z][a-z0-9._-]{0,63}$/.test(item)) ||
      new Set(provider.capabilities).size !== provider.capabilities.length ||
      typeof provider.listProjects !== "function" ||
      typeof provider.openProject !== "function" ||
      (provider.capabilities.includes("android.toolchain.inspect") &&
        typeof provider.inspectAndroidToolchain !== "function") ||
      (provider.capabilities.includes("android.build.debug.start") &&
        typeof provider.startAndroidBuild !== "function") ||
      (provider.capabilities.includes("android.build.debug.status") &&
        (typeof provider.getAndroidBuildJob !== "function" ||
          typeof provider.getLatestAndroidBuildJob !== "function")) ||
      (provider.capabilities.includes("android.build.debug.transfer") &&
        typeof provider.transferAndroidBuildArtifact !== "function") ||
      (provider.capabilities.includes("test.run") &&
        typeof provider.createSmartTestContext !== "function")) {
    fail("QX_MCP_PROVIDER_INVALID", "Each environment provider must declare an id, name, capabilities, listProjects, and openProject");
  }
  return Object.freeze({
    id: provider.id,
    name: provider.name,
    capabilities: Object.freeze([...provider.capabilities]),
    listProjects: provider.listProjects,
    openProject: provider.openProject,
    ...(provider.capabilities.includes("android.toolchain.inspect")
      ? { inspectAndroidToolchain: provider.inspectAndroidToolchain } : {}),
    ...(provider.capabilities.includes("android.build.debug.start")
      ? { startAndroidBuild: provider.startAndroidBuild } : {}),
    ...(provider.capabilities.includes("android.build.debug.status")
      ? {
          getAndroidBuildJob: provider.getAndroidBuildJob,
          getLatestAndroidBuildJob: provider.getLatestAndroidBuildJob
        } : {}),
    ...(provider.capabilities.includes("android.build.debug.transfer")
      ? { transferAndroidBuildArtifact: provider.transferAndroidBuildArtifact } : {}),
    ...(provider.capabilities.includes("test.run")
      ? { createSmartTestContext: provider.createSmartTestContext } : {})
  });
}

function requireCapability(provider, capability) {
  if (!provider.capabilities.includes(capability)) {
    fail("QX_MCP_CAPABILITY_UNAVAILABLE",
      "Environment provider " + provider.id + " does not declare capability " + capability);
  }
}

export function formatRepairExecutionReport(report) {
  const statusLabels = {
    applied: "اكتمل / Applied",
    partial: "جزئي / Partial",
    failed: "فشل / Failed",
    cancelled: "أُلغي / Cancelled"
  };
  const fileStatusLabels = {
    applied: "طُبّق / Applied",
    failed: "فشل / Failed",
    cancelled: "أُلغي / Cancelled",
    not_run: "لم يُنفّذ / Not run"
  };
  const evidence = Array.isArray(report?.fileEvidence) ? report.fileEvidence : [];
  const writes = Array.isArray(report?.writes) ? report.writes : [];
  const lines = [
    "نتيجة تنفيذ إصلاح QX / QX repair execution result",
    "الحالة / Status: " + (statusLabels[report?.status] ?? String(report?.status ?? "غير معروف / Unknown")),
    "الملفات المطبّقة / Applied files: " + writes.length,
    "إجمالي الملفات / Total files: " + evidence.length
  ];

  for (const item of evidence) {
    const path = typeof item?.relativePath === "string" ? item.relativePath : "(unknown path)";
    const label = fileStatusLabels[item?.status] ?? String(item?.status ?? "unknown");
    lines.push("- " + path + ": " + label);
  }

  if (report?.failure) {
    const code = typeof report.failure.code === "string" ? report.failure.code : "QX_REPAIR_FAILED";
    const message = typeof report.failure.message === "string"
      ? report.failure.message.slice(0, 1000) : "Repair execution stopped";
    lines.push("سبب التوقف / Failure: " + code + " — " + message);
  }

  if (Array.isArray(report?.remainingPaths) && report.remainingPaths.length > 0) {
    lines.push("المسارات المتبقية / Remaining paths:");
    for (const path of report.remainingPaths) lines.push("- " + String(path));
  }

  return lines.join("\\n");
}

function result(value, displayText = JSON.stringify(value)) {
  return {
    content: [{ type: "text", text: displayText }],
    structuredContent: value,
    isError: false
  };
}

function toolError(error) {
  return {
    content: [{ type: "text", text: JSON.stringify({
      code: typeof error?.code === "string" ? error.code : "QX_MCP_TOOL_FAILED",
      message: typeof error?.message === "string" ? error.message.slice(0, 1000) : "MCP tool failed"
    }) }],
    isError: true
  };
}

export function createQXMCPServer({
  providers = [], approvalHost = null, integrationBroker = null,
  integrationToolBindings = {}, resolveIntegrationAuthorizationContext = null
} = {}) {
  if (!Array.isArray(providers) || providers.length > MAX_PROVIDERS) {
    fail("QX_MCP_PROVIDER_INVALID", "providers must be an array of at most " + MAX_PROVIDERS + " entries");
  }
  const normalized = providers.map(normalizeProvider);
  if (new Set(normalized.map(provider => provider.id)).size !== normalized.length) {
    fail("QX_MCP_PROVIDER_INVALID", "Environment provider identifiers must be unique");
  }
  if (approvalHost !== null && typeof approvalHost !== "function") {
    fail("QX_MCP_APPROVAL_HOST_INVALID", "approvalHost must be a trusted host callback");
  }
  if (!isPlainObject(integrationToolBindings)) {
    fail("QX_MCP_INTEGRATION_CONFIG_INVALID", "integrationToolBindings must be an object keyed by MCP tool name");
  }
  const integrationBindings = new Map();
  const knownToolNames = new Set(TOOL_DEFINITIONS.map(tool => tool.name));
  for (const [toolName, binding] of Object.entries(integrationToolBindings)) {
    if (!knownToolNames.has(toolName) || !isPlainObject(binding) ||
        typeof binding.connector !== "string" || !/^[a-z][a-z0-9-]{0,63}$/.test(binding.connector) ||
        typeof binding.operation !== "string" || !/^[a-z][a-z0-9-]{0,63}$/.test(binding.operation)) {
      fail("QX_MCP_INTEGRATION_CONFIG_INVALID", "Each integration binding must map a registered MCP tool to a valid connector operation");
    }
    integrationBindings.set(toolName, Object.freeze({
      connector: binding.connector, operation: binding.operation
    }));
  }
  if (integrationBindings.size > 0 &&
      (!integrationBroker || typeof integrationBroker.request !== "function" ||
       integrationBroker.authorizationMode !== "v2" ||
       typeof resolveIntegrationAuthorizationContext !== "function")) {
    fail("QX_MCP_INTEGRATION_CONFIG_INVALID",
      "MCP integration bindings require a V2 Integration Broker and a trusted host authorization-context resolver");
  }
  if (integrationBindings.size === 0 && resolveIntegrationAuthorizationContext !== null &&
      typeof resolveIntegrationAuthorizationContext !== "function") {
    fail("QX_MCP_INTEGRATION_CONFIG_INVALID", "resolveIntegrationAuthorizationContext must be a function");
  }

  const providerMap = new Map(normalized.map(provider => [provider.id, provider]));

  async function resolveProjectContext(providerIdValue, projectIdValue, { signal } = {}) {
    throwIfAborted(signal);
    const providerId = boundedText(providerIdValue, "providerId", 80);
    const projectId = boundedText(projectIdValue, "projectId", 128);
    const provider = providerMap.get(providerId);
    if (!provider) fail("QX_MCP_PROVIDER_NOT_FOUND", "The requested environment provider is not registered");
    requireCapability(provider, "project.open");
    const context = await provider.openProject(projectId, { signal });
    throwIfAborted(signal);
    if (!isPlainObject(context) || !context.project) {
      fail("QX_MCP_PROVIDER_RESULT_INVALID", "Environment provider did not return a QX project context");
    }
    assertProjectApproved(context.project, { expectedDigest: context.project.digest });
    if (context.project.projectId !== projectId) {
      fail("QX_MCP_PROJECT_MISMATCH", "Environment provider opened a different project than requested");
    }
    return Object.freeze({ provider, context });
  }

  async function callTool(name, args = {}, { signal, principal } = {}) {
    if (!isPlainObject(args)) fail("QX_MCP_INPUT_INVALID", "Tool arguments must be a JSON object");
    safeJsonSize(args);
    throwIfAborted(signal);

    const integrationBinding = integrationBindings.get(name);
    if (integrationBinding) {
      if (!principal || principal.identityStatus !== "verified_human" ||
          typeof principal.actor !== "string" || typeof principal.subject !== "string") {
        fail("QX_MCP_HUMAN_IDENTITY_REQUIRED", "A verified human identity is required for broker-backed MCP tools");
      }
      const authorizationContext = await resolveIntegrationAuthorizationContext(Object.freeze({
        identityStatus: principal.identityStatus,
        issuer: principal.issuer,
        subject: principal.subject,
        actor: principal.actor,
        scopes: Object.freeze([...(principal.scopes ?? [])]),
        authenticationMethods: Object.freeze([...(principal.authenticationMethods ?? [])]),
        toolName: name,
        connector: integrationBinding.connector,
        operation: integrationBinding.operation
      }));
      throwIfAborted(signal);
      if (!isPlainObject(authorizationContext)) {
        fail("QX_MCP_INTEGRATION_CONTEXT_UNAVAILABLE",
          "The trusted host could not resolve the integration authorization context");
      }
      const brokerResponse = await integrationBroker.request(
        integrationBinding.connector,
        integrationBinding.operation,
        JSON.stringify(args),
        {
          authorizationContext: Object.freeze({ ...authorizationContext }),
          signal
        }
      );
      let brokerValue;
      try { brokerValue = JSON.parse(brokerResponse); }
      catch { fail("QX_MCP_INTEGRATION_RESPONSE_INVALID", "Integration Broker returned invalid JSON"); }
      return result(brokerValue);
    }

    if (name === "qx_language_execute") {
      if (typeof args.source !== "string" || args.source.trim().length === 0 || args.source.length > 100000) {
        fail("QX_LANGUAGE_INPUT_INVALID", "source must be a non-empty QX program of at most 100000 characters");
      }
      try {
        const ast = parse(args.source);
        const semantic = analyze(ast);
        if (!semantic.valid) {
          return result({
            ok: false,
            phase: "semantic",
            diagnostics: semantic.diagnostics,
            sourceLength: args.source.length
          });
        }
        const module = lowerToQIR(ast, semantic);
        const execution = runQIR(module, {
          uiLock: createDefaultUILock(),
          limits: {
            maxInstructions: 10000,
            maxCallDepth: 64,
            maxListLength: 1000,
            maxStringLength: 100000
          }
        });
        const instructionCount = [module.initializer, ...(module.functions ?? [])]
          .flatMap(fn => fn.blocks ?? [])
          .reduce((count, block) => count + (block.instructions?.length ?? 0), 0);
        return result({
          ok: true,
          phase: "executed",
          qirVersion: module.version,
          instructionCount,
          execution,
          writesFiles: false,
          usesExternalProviders: false
        });
      } catch (error) {
        return result({
          ok: false,
          phase: error?.name === "QXParseError" || error?.name === "QXLexError"
            ? "parser"
            : error?.name === "QIRValidationError"
              ? "qir"
              : "runtime",
          error: {
            code: typeof error?.code === "string" ? error.code : "QX_LANGUAGE_EXECUTION_FAILED",
            message: typeof error?.message === "string" ? error.message.slice(0, 1000) : "QX execution failed",
            location: error?.location ?? null
          }
        });
      }
    }

    if (name === "qx_android_build_debug_start") {
      const { provider, context } = await resolveProjectContext(
        args.providerId, args.projectId, { signal }
      );
      requireCapability(provider, "android.build.debug.start");
      const expectedProjectDigest = boundedText(
        args.expectedProjectDigest, "expectedProjectDigest", 80
      );
      if (context.project.digest !== expectedProjectDigest) {
        fail("QX_MCP_PROJECT_DIGEST_MISMATCH",
          "The approved Android project changed before the build request");
      }
      if (context.project.target !== "android") {
        fail("QX_ANDROID_BUILD_TARGET_UNSUPPORTED",
          "Only approved Android projects can be built as APK");
      }
      const job = await provider.startAndroidBuild({
        project: context.project,
        expectedProjectDigest,
        signal
      });
      if (!isPlainObject(job) || typeof job.jobId !== "string" ||
          job.projectId !== context.project.projectId ||
          job.projectDigest !== expectedProjectDigest || job.status !== "queued") {
        fail("QX_MCP_PROVIDER_RESULT_INVALID",
          "Android build provider returned an invalid job receipt");
      }
      return result(job);
    }

    if (name === "qx_android_build_debug_latest") {
      const provider = providerMap.get(boundedText(args.providerId, "providerId", 80));
      if (!provider) fail("QX_MCP_PROVIDER_NOT_FOUND", "The requested environment provider is not registered");
      requireCapability(provider, "android.build.debug.status");
      const projectId = boundedText(args.projectId, "projectId", 128);
      const job = await provider.getLatestAndroidBuildJob({ projectId, signal });
      throwIfAborted(signal);
      if (job !== null && (!isPlainObject(job) ||
          typeof job.jobId !== "string" || job.projectId !== projectId ||
          typeof job.status !== "string")) {
        fail("QX_MCP_PROVIDER_RESULT_INVALID",
          "Android build provider returned an invalid latest job record");
      }
      return result({ job });
    }

    if (name === "qx_android_build_debug_status") {
      const provider = providerMap.get(boundedText(args.providerId, "providerId", 80));
      if (!provider) fail("QX_MCP_PROVIDER_NOT_FOUND", "The requested environment provider is not registered");
      requireCapability(provider, "android.build.debug.status");
      const projectId = boundedText(args.projectId, "projectId", 128);
      const status = await provider.getAndroidBuildJob({
        jobId: boundedText(args.jobId, "jobId", 36),
        projectId,
        signal
      });
      throwIfAborted(signal);
      if (!isPlainObject(status) || typeof status.status !== "string" ||
          typeof status.jobId !== "string" || status.projectId !== projectId) {
        fail("QX_MCP_PROVIDER_RESULT_INVALID",
          "Android build provider returned an invalid job status");
      }
      return result(status);
    }

    if (name === "qx_android_build_debug_artifact_transfer") {
      const { provider, context } = await resolveProjectContext(
        args.providerId, args.projectId, { signal }
      );
      requireCapability(provider, "android.build.debug.transfer");
      const expectedProjectDigest = boundedText(
        args.expectedProjectDigest, "expectedProjectDigest", 80
      );
      const expectedArtifactSha256 = boundedText(
        args.expectedArtifactSha256, "expectedArtifactSha256", 64
      );
      if (!/^sha256:[0-9a-f]{64}$/.test(expectedProjectDigest) ||
          !/^[0-9a-f]{64}$/.test(expectedArtifactSha256) ||
          !Number.isSafeInteger(args.expectedArtifactSize) ||
          args.expectedArtifactSize < 1 || args.expectedArtifactSize > 150 * 1024 * 1024) {
        fail("QX_MCP_INPUT_INVALID", "Expected APK digest or size is invalid");
      }
      if (context.project.digest !== expectedProjectDigest ||
          context.project.target !== "android") {
        fail("QX_MCP_PROJECT_DIGEST_MISMATCH",
          "The approved Android project changed before artifact transfer");
      }
      const receipt = await provider.transferAndroidBuildArtifact({
        project: context.project,
        expectedProjectDigest,
        jobId: boundedText(args.jobId, "jobId", 36),
        expectedArtifactSha256,
        expectedArtifactSize: args.expectedArtifactSize,
        signal
      });
      throwIfAborted(signal);
      if (!isPlainObject(receipt) || receipt.jobId !== args.jobId ||
          receipt.projectId !== context.project.projectId ||
          receipt.projectDigest !== expectedProjectDigest ||
          receipt.sha256 !== expectedArtifactSha256 ||
          receipt.sizeBytes !== args.expectedArtifactSize ||
          receipt.fileName !== args.jobId + ".apk" ||
          receipt.signatureVerified !== true || receipt.zipalignVerified !== true) {
        fail("QX_MCP_PROVIDER_RESULT_INVALID",
          "Android artifact receiver returned a receipt that does not match the requested APK");
      }
      return result(receipt);
    }

    if (name === "qx_android_toolchain_probe") {
      const provider = providerMap.get(boundedText(args.providerId, "providerId", 80));
      if (!provider) fail("QX_MCP_PROVIDER_NOT_FOUND", "The requested environment provider is not registered");
      requireCapability(provider, "android.toolchain.inspect");
      if (args.requireNdk !== undefined && typeof args.requireNdk !== "boolean") {
        fail("QX_MCP_INPUT_INVALID", "requireNdk must be a boolean when supplied");
      }
      const report = await provider.inspectAndroidToolchain({
        requireNdk: args.requireNdk === true,
        signal
      });
      throwIfAborted(signal);
      if (!isPlainObject(report) || report.schemaVersion !== "QX_ANDROID_TOOLCHAIN_V1" ||
          report.providerId !== provider.id || typeof report.ready !== "boolean" ||
          !Array.isArray(report.checks) || report.checks.length > 32) {
        fail("QX_MCP_PROVIDER_RESULT_INVALID", "Android toolchain provider returned an invalid capability report");
      }
      return result(report);
    }

    if (name === "qx_environment_list") {
      return result(normalized.map(({ id, name, capabilities }) => ({ id, name, capabilities })));
    }

    if (name === "qx_project_list") {
      const provider = providerMap.get(boundedText(args.providerId, "providerId", 80));
      if (!provider) fail("QX_MCP_PROVIDER_NOT_FOUND", "The requested environment provider is not registered");
      requireCapability(provider, "project.list");
      const projects = await provider.listProjects({ signal });
      throwIfAborted(signal);
      if (!Array.isArray(projects) || projects.length > MAX_PROJECTS) {
        fail("QX_MCP_PROVIDER_RESULT_INVALID", "Environment provider returned an invalid project list");
      }
      const safeProjects = projects.map(item => {
        if (!isPlainObject(item) || typeof item.projectId !== "string" ||
            item.projectId.length < 1 || item.projectId.length > 128 ||
            (item.title !== undefined && (typeof item.title !== "string" || item.title.length > 200))) {
          fail("QX_MCP_PROVIDER_RESULT_INVALID", "Environment provider returned malformed project metadata");
        }
        return { projectId: item.projectId, title: item.title ?? null };
      });
      return result(safeProjects);
    }

    if (name === "qx_project_select") {
      const { provider, context } = await resolveProjectContext(args.providerId, args.projectId, { signal });
      return result({
        providerId: provider.id,
        projectId: context.project.projectId,
        projectDigest: context.project.digest,
        revision: context.project.revision,
        target: context.project.target,
        capabilities: provider.capabilities,
        contextPersistence: "stateless; include providerId and projectId in each subsequent tool call"
      });
    }

    if (name === "qx_project_draft_create") {
      const projectId = boundedText(args.projectId, "projectId", 128);
      const target = args.target;
      const title = boundedText(args.title, "title", 120);
      const description = boundedText(args.description, "description", 4000);
      if (!["web", "android"].includes(target) ||
          !Array.isArray(args.requirements) || !Array.isArray(args.pages)) {
        fail("QX_MCP_INPUT_INVALID", "A target, requirements array, and pages array are required");
      }
      const input = {
        projectId, target, title, description,
        requirements: args.requirements,
        pages: args.pages
      };
      const project = args.existingProject === undefined
        ? createProjectDraft(input)
        : reviseProjectDraft(args.existingProject, {
            target, title, description,
            requirements: args.requirements,
            pages: args.pages
          });
      if (project.projectId !== projectId) {
        fail("QX_MCP_PROJECT_MISMATCH", "Revised project ID does not match the requested project");
      }
      return result(project);
    }

    if (name === "qx_project_review_submit") {
      if (!isPlainObject(args.project)) {
        fail("QX_MCP_INPUT_INVALID", "A QX Core project manifest is required");
      }
      return result(submitProjectForReview(args.project));
    }

    if (name === "qx_project_approve") {
      if (!isPlainObject(args.project)) {
        fail("QX_MCP_INPUT_INVALID", "A QX Core project manifest is required");
      }
      const approved = approveProjectDraft(args.project, {
        approvedDigest: args.approvedDigest
      });
      return result(assertProjectApproved(approved, {
        expectedDigest: args.approvedDigest
      }));
    }

    if (name === "qx_project_manifest_validate") {
      const project = args.project;
      if (!isPlainObject(project)) {
        fail("QX_MCP_INPUT_INVALID", "A QX Core project manifest is required");
      }
      if (project.status === "approved") {
        assertProjectApproved(project, { expectedDigest: project.digest });
      } else if (project.status === "ready_for_review") {
        approveProjectDraft(project, { approvedDigest: project.digest });
      } else if (project.status === "draft" || project.status === "needs_clarification") {
        submitProjectForReview(project);
      } else {
        fail("QX_MCP_PROJECT_STATUS_INVALID", "Stored project manifest has an unsupported status");
      }
      return result({ valid: true, projectId: project.projectId, digest: project.digest, status: project.status });
    }

    if (name === "qx_project_diagnose") {
      const message = boundedText(args.message, "message", 4000);
      const diagnostic = createProjectDiagnostic({
        error: {
          name: args.errorName ?? "Error",
          code: args.code ?? null,
          message
        },
        phase: args.phase,
        source: args.source,
        certainty: args.certainty,
        severity: args.severity ?? "error",
        filePath: args.filePath,
        artifactId: args.artifactId
      });
      return result(diagnostic);
    }

    if (name === "qx_repair_propose") {
      const { context } = await resolveProjectContext(args.providerId, args.projectId, { signal });
      const proposal = createProjectRepairProposal({
        diagnostic: args.diagnostic,
        projectDigest: context.project.digest,
        basis: args.basis,
        risk: args.risk ?? "medium",
        changes: args.changes,
        tests: args.tests
      });
      return result(proposal);
    }

    if (name === "qx_repair_preview") {
      const { context } = await resolveProjectContext(args.providerId, args.projectId, { signal });
      if (!isPlainObject(args.proposal) || !Array.isArray(args.changes) ||
          args.changes.length < 1 || args.changes.length > MAX_CHANGES) {
        fail("QX_MCP_INPUT_INVALID", "A repair proposal and 1–20 exact changes are required");
      }
      if (args.proposal.projectDigest !== context.project.digest ||
          args.proposal.status !== "proposed" ||
          args.proposal.application !== "not_applied" ||
          typeof args.proposal.id !== "string" ||
          !/^qxrepair:[a-f0-9]{64}$/.test(args.proposal.id)) {
        fail("QX_MCP_REPAIR_PROPOSAL_MISMATCH", "Repair proposal is stale or does not belong to the selected project");
      }
      const paths = args.proposal.changes?.map(change => change.filePath);
      if (!Array.isArray(paths) || paths.length !== args.changes.length ||
          args.changes.some((change, index) => change.relativePath !== paths[index])) {
        fail("QX_MCP_REPAIR_PROPOSAL_MISMATCH", "Exact change paths and order must match the repair proposal");
      }
      const changesDigest = createProjectRepairChangeSetDigest(args.changes);
      return result({
        projectId: context.project.projectId,
        projectDigest: context.project.digest,
        proposalId: args.proposal.id,
        changesDigest,
        changes: args.changes.map(change => ({
          relativePath: change.relativePath,
          mode: change.mode,
          expectedContentDigest: change.expectedContentDigest,
          content: change.content
        })),
        writesFiles: false,
        approvalRequested: false
      });
    }

    if (name === "qx_smart_test") {
      const { provider, context } = await resolveProjectContext(args.providerId, args.projectId, { signal });
      requireCapability(provider, "test.run");
      const testContext = typeof provider.createSmartTestContext === "function"
        ? await provider.createSmartTestContext(context.project, { signal })
        : context;
      throwIfAborted(signal);
      if (!testContext?.buildPlan || !Array.isArray(testContext.testCases) ||
          !Array.isArray(testContext.testCapabilities) || !isPlainObject(testContext.testExecutors)) {
        fail("QX_MCP_TEST_CONTEXT_UNAVAILABLE",
          "Selected environment has not supplied a trusted build plan, test cases, capabilities, and executors");
      }
      const report = await runProjectSmartTestRunner(context.project, testContext.buildPlan, {
        expectedProjectDigest: context.project.digest,
        testCases: testContext.testCases,
        capabilities: testContext.testCapabilities,
        executors: testContext.testExecutors,
        fileDigests: args.fileDigests ?? {},
        scope: args.scope ?? "all",
        timeoutMs: args.timeoutMs ?? 30000,
        signal
      });
      return result(report);
    }

    if (name === "qx_repair_execute") {
      const { provider, context } = await resolveProjectContext(args.providerId, args.projectId, { signal });
      if (typeof approvalHost !== "function") {
        fail("QX_MCP_TRUSTED_APPROVAL_HOST_REQUIRED",
          "Repair execution is disabled because no trusted human-approval host is connected");
      }
      requireCapability(provider, "workspace.write");
      if (!context.workspace) {
        fail("QX_MCP_WORKSPACE_UNAVAILABLE", "The selected provider does not expose a QX Workspace for authorized repair");
      }
      if (!isPlainObject(args.proposal) || !Array.isArray(args.changes) ||
          args.changes.length < 1 || args.changes.length > MAX_CHANGES) {
        fail("QX_MCP_INPUT_INVALID", "A repair proposal and 1–20 exact changes are required");
      }
      if (Buffer.byteLength(JSON.stringify(args), "utf8") > 96 * 1024) {
        fail("QX_MCP_INPUT_TOO_LARGE",
          "A repair request must fit the existing 128 KiB Android-to-Termux transport limit");
      }
      let totalBytes = 0;
      for (const change of args.changes) {
        if (!isPlainObject(change) || typeof change.content !== "string") {
          fail("QX_MCP_INPUT_INVALID", "Each repair change must include exact UTF-8 content");
        }
        totalBytes += Buffer.byteLength(change.content, "utf8");
        if (Buffer.byteLength(change.content, "utf8") > MAX_CHANGE_BYTES ||
            totalBytes > 20 * 1024 * 1024) {
          fail("QX_MCP_INPUT_TOO_LARGE", "Repair content exceeds QX authorization limits");
        }
      }
      const challenge = createProjectRepairApprovalChallenge({
        project: context.project,
        expectedProjectDigest: context.project.digest,
        proposal: args.proposal,
        changes: args.changes
      });
      const serializedChallenge = serializeProjectRepairApprovalChallenge(challenge);
      const approvalResult = await approvalHost(Object.freeze({
        signal,
        providerId: provider.id,
        project: Object.freeze({
          projectId: context.project.projectId,
          title: context.project.title,
          digest: context.project.digest
        }),
        proposal: args.proposal,
        changes: args.changes,
        challenge,
        serializedChallenge
      }));
      if (!isPlainObject(approvalResult) || approvalResult.approved !== true ||
          typeof approvalResult.signature !== "string") {
        return result({ status: "approval_declined_or_unavailable", writes: [] });
      }
      const authorization = authorizeProjectRepair({
        project: context.project,
        expectedProjectDigest: context.project.digest,
        proposal: args.proposal,
        changes: args.changes,
        approval: { challenge, signature: approvalResult.signature }
      });
      setProjectWorkspaceApproval(context.workspace, {
        challengeId: challenge.challengeId,
        signature: approvalResult.signature,
        changes: args.changes
      });
      const report = await executeProjectRepair({
        authorization,
        workspace: context.workspace,
        project: context.project,
        expectedProjectDigest: context.project.digest,
        signal
      });
      return result(report, formatRepairExecutionReport(report));
    }

    fail("QX_MCP_TOOL_NOT_FOUND", "Unknown QX MCP tool: " + String(name).slice(0, 120));
  }

  return Object.freeze({
    name: SERVER_NAME,
    version: SERVER_VERSION,
    tools: TOOL_DEFINITIONS,
    async callTool(name, args, options) {
      try { return await callTool(name, args, options); }
      catch (error) { return toolError(error); }
    },
    listTools() { return TOOL_DEFINITIONS; },
    listEnvironments() {
      return normalized.map(({ id, name, capabilities }) => ({ id, name, capabilities }));
    }
  });
}

export { createQXStdioTransport } from "./stdio-transport.js";
