package com.ali.qx;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Strict, Android-independent validation for the ALI-QX mobile MCP handshake. */
final class TermuxMcpHandshakeGuards {
    static final String PROTOCOL_VERSION = "2026-07-28";
    static final String SERVER_NAME = "ali-qx-ai-assistant-mcp";
    static final String SERVER_VERSION = "0.1.0";
    static final List<String> REQUIRED_TOOL_NAMES = Collections.unmodifiableList(Arrays.asList(
            "qx_environment_list",
            "qx_android_toolchain_probe",
            "qx_project_list",
            "qx_project_select",
            "qx_project_manifest_validate",
            "qx_project_diagnose"
    ));

    static final List<String> WORKSPACE_READ_TOOL_NAMES = Collections.unmodifiableList(Arrays.asList(
            "qx_workspace_project_list",
            "qx_workspace_entries",
            "qx_workspace_read",
            "qx_workspace_analyze"
    ));
    static final List<String> ALL_READ_ONLY_TOOL_NAMES;

    static {
        java.util.ArrayList<String> names = new java.util.ArrayList<>(REQUIRED_TOOL_NAMES);
        names.addAll(WORKSPACE_READ_TOOL_NAMES);
        ALL_READ_ONLY_TOOL_NAMES = Collections.unmodifiableList(names);
    }

    static final List<String> ASSISTANT_BASE_TOOL_NAMES = Collections.unmodifiableList(Arrays.asList(
            "qx_environment_list",
            "qx_android_toolchain_probe",
            "qx_project_list",
            "qx_project_select",
            "qx_project_manifest_validate",
            "qx_project_diagnose",
            "qx_project_draft_create",
            "qx_project_review_submit",
            "qx_repair_propose",
            "qx_repair_preview"
    ));
    static final List<String> SMART_TEST_TOOL_NAMES = Collections.unmodifiableList(Arrays.asList("qx_smart_test"));
    static final List<String> BUILD_STATUS_TOOL_NAMES = Collections.unmodifiableList(Arrays.asList(
            "qx_android_build_debug_latest",
            "qx_android_build_debug_status"
    ));
    static final String BUILD_START_TOOL_NAME = "qx_android_build_debug_start";
    static final String BUILD_ARTIFACT_TRANSFER_TOOL_NAME = "qx_android_build_debug_artifact_transfer";
    static final String WEB_SEARCH_TOOL_NAME = "qx_web_search";
    static final List<String> FULL_ASSISTANT_WITH_SMART_TEST_AND_BUILD_START_TOOL_NAMES;
    static final List<String> FULL_ASSISTANT_WITH_SMART_TEST_AND_BUILD_START_AND_ARTIFACT_TRANSFER_TOOL_NAMES;
    static final List<String> WORKSPACE_WITH_SMART_TEST_AND_BUILD_START_AND_ARTIFACT_TRANSFER_TOOL_NAMES;
    static final List<String> BASE_WITH_SMART_TEST_TOOL_NAMES;
    static final List<String> BASE_WITH_BUILD_STATUS_TOOL_NAMES;
    static final List<String> BASE_WITH_SMART_AND_BUILD_STATUS_TOOL_NAMES;
    static final List<String> WORKSPACE_WITH_SMART_TEST_TOOL_NAMES;
    static final List<String> WORKSPACE_WITH_BUILD_STATUS_TOOL_NAMES;
    static final List<String> WORKSPACE_WITH_SMART_AND_BUILD_STATUS_TOOL_NAMES;
    static final List<String> ALL_ASSISTANT_TOOL_NAMES;
    static final List<String> FULL_ASSISTANT_LEGACY_TOOL_NAMES;
    static final List<String> FULL_ASSISTANT_LEGACY_WITH_SMART_TEST_TOOL_NAMES;
    static final List<String> FULL_ASSISTANT_TOOL_NAMES;
    static final List<String> FULL_ASSISTANT_WITH_SMART_TEST_TOOL_NAMES;

    static {
        java.util.ArrayList<String> base = new java.util.ArrayList<>(ASSISTANT_BASE_TOOL_NAMES);
        base.addAll(WORKSPACE_READ_TOOL_NAMES);
        ALL_ASSISTANT_TOOL_NAMES = Collections.unmodifiableList(base);
        java.util.ArrayList<String> legacyFull = new java.util.ArrayList<>(base);
        legacyFull.add("qx_repair_execute");
        FULL_ASSISTANT_LEGACY_TOOL_NAMES = Collections.unmodifiableList(legacyFull);
        java.util.ArrayList<String> baseWithSmart = new java.util.ArrayList<>(ASSISTANT_BASE_TOOL_NAMES);
        baseWithSmart.addAll(SMART_TEST_TOOL_NAMES);
        BASE_WITH_SMART_TEST_TOOL_NAMES = Collections.unmodifiableList(baseWithSmart);
        java.util.ArrayList<String> baseWithBuild = new java.util.ArrayList<>(ASSISTANT_BASE_TOOL_NAMES);
        baseWithBuild.addAll(BUILD_STATUS_TOOL_NAMES);
        BASE_WITH_BUILD_STATUS_TOOL_NAMES = Collections.unmodifiableList(baseWithBuild);
        java.util.ArrayList<String> baseWithSmartAndBuild = new java.util.ArrayList<>(baseWithSmart);
        baseWithSmartAndBuild.addAll(BUILD_STATUS_TOOL_NAMES);
        BASE_WITH_SMART_AND_BUILD_STATUS_TOOL_NAMES = Collections.unmodifiableList(baseWithSmartAndBuild);
        java.util.ArrayList<String> workspaceWithSmart = new java.util.ArrayList<>(base);
        workspaceWithSmart.addAll(SMART_TEST_TOOL_NAMES);
        WORKSPACE_WITH_SMART_TEST_TOOL_NAMES = Collections.unmodifiableList(workspaceWithSmart);
        java.util.ArrayList<String> workspaceWithBuild = new java.util.ArrayList<>(base);
        workspaceWithBuild.addAll(BUILD_STATUS_TOOL_NAMES);
        WORKSPACE_WITH_BUILD_STATUS_TOOL_NAMES = Collections.unmodifiableList(workspaceWithBuild);
        java.util.ArrayList<String> workspaceWithSmartAndBuild = new java.util.ArrayList<>(workspaceWithSmart);
        workspaceWithSmartAndBuild.addAll(BUILD_STATUS_TOOL_NAMES);
        WORKSPACE_WITH_SMART_AND_BUILD_STATUS_TOOL_NAMES = Collections.unmodifiableList(workspaceWithSmartAndBuild);
        java.util.ArrayList<String> legacyWithSmart = new java.util.ArrayList<>(workspaceWithSmart);
        legacyWithSmart.add("qx_repair_execute");
        FULL_ASSISTANT_LEGACY_WITH_SMART_TEST_TOOL_NAMES = Collections.unmodifiableList(legacyWithSmart);
        java.util.ArrayList<String> fullWithBuild = new java.util.ArrayList<>(workspaceWithBuild);
        fullWithBuild.add("qx_repair_execute");
        FULL_ASSISTANT_TOOL_NAMES = Collections.unmodifiableList(fullWithBuild);
        java.util.ArrayList<String> fullWithSmartAndBuild = new java.util.ArrayList<>(workspaceWithSmartAndBuild);
        fullWithSmartAndBuild.add("qx_repair_execute");
        FULL_ASSISTANT_WITH_SMART_TEST_TOOL_NAMES = Collections.unmodifiableList(fullWithSmartAndBuild);
        java.util.ArrayList<String> fullWithSmartAndBuildStart = new java.util.ArrayList<>(fullWithSmartAndBuild);
        fullWithSmartAndBuildStart.add(BUILD_START_TOOL_NAME);
        FULL_ASSISTANT_WITH_SMART_TEST_AND_BUILD_START_TOOL_NAMES =
                Collections.unmodifiableList(fullWithSmartAndBuildStart);
        java.util.ArrayList<String> fullWithSmartAndBuildStartAndTransfer =
                new java.util.ArrayList<>(fullWithSmartAndBuildStart);
        fullWithSmartAndBuildStartAndTransfer.add(BUILD_ARTIFACT_TRANSFER_TOOL_NAME);
        FULL_ASSISTANT_WITH_SMART_TEST_AND_BUILD_START_AND_ARTIFACT_TRANSFER_TOOL_NAMES =
                Collections.unmodifiableList(fullWithSmartAndBuildStartAndTransfer);
        java.util.ArrayList<String> workspaceWithSmartAndBuildStartAndTransfer =
                new java.util.ArrayList<>(workspaceWithSmartAndBuild);
        workspaceWithSmartAndBuildStartAndTransfer.add(BUILD_START_TOOL_NAME);
        workspaceWithSmartAndBuildStartAndTransfer.add(BUILD_ARTIFACT_TRANSFER_TOOL_NAME);
        WORKSPACE_WITH_SMART_TEST_AND_BUILD_START_AND_ARTIFACT_TRANSFER_TOOL_NAMES =
                Collections.unmodifiableList(workspaceWithSmartAndBuildStartAndTransfer);
    }

    private TermuxMcpHandshakeGuards() { }

    static void requireResponseIdentity(String jsonrpc, Object responseId, int expectedId) {
        requireResponseIdentity(jsonrpc, responseId, expectedId,
                responseId != null, responseId == null, Collections.emptyList());
    }

    static void requireResponseIdentity(
            String jsonrpc, Object responseId, int expectedId,
            boolean responseIdPresent, boolean responseIdNull, List<String> responseKeys) {
        requireResponseIdentity(jsonrpc, responseId, expectedId,
                responseIdPresent, responseIdNull, responseKeys,
                null, false, false, null, null);
    }

    static void requireResponseIdentity(
            String jsonrpc, Object responseId, int expectedId,
            boolean responseIdPresent, boolean responseIdNull, List<String> responseKeys,
            String requestMethod, boolean requestIdPresent, boolean requestMetaValid,
            Object errorCode, Object errorMessage) {
        // JSON-RPC parse errors may not be correlatable to a request ID. Accept only
        // this error code without an ID; the caller still validates and surfaces the error.
        if ("2.0".equals(jsonrpc)
                && errorCode instanceof Number
                && ((Number) errorCode).intValue() == -32700
                && (!responseIdPresent || responseIdNull)) {
            return;
        }
        if (!"2.0".equals(jsonrpc) || !(responseId instanceof Number)) {
            throw new IllegalStateException(
                    "MCP returned an invalid JSON-RPC response identity"
                            + " (jsonrpc=" + diagnosticValue(jsonrpc)
                            + ", responseId=" + diagnosticValue(responseId)
                            + ", responseIdPresent=" + responseIdPresent
                            + ", responseIdNull=" + responseIdNull
                            + ", responseKeys=" + diagnosticKeys(responseKeys)
                            + ", requestMethod=" + diagnosticMethod(requestMethod, 40)
                            + ", requestIdPresent=" + requestIdPresent
                            + ", requestMetaValid=" + requestMetaValid
                            + ", errorCode=" + diagnosticValue(errorCode)
                            + ", errorMessage=" + diagnosticText(errorMessage, 160)
                            + ", expectedId=" + expectedId + ")"
            );
        }
        Number number = (Number) responseId;
        if (number.doubleValue() != expectedId || number.longValue() != expectedId) {
            throw new IllegalStateException(
                    "MCP returned a response with an unexpected JSON-RPC id"
                            + " (responseId=" + diagnosticValue(responseId)
                            + ", expectedId=" + expectedId + ")"
            );
        }
    }

    private static String diagnosticKeys(List<String> keys) {
        if (keys == null || keys.isEmpty()) return "[]";
        StringBuilder result = new StringBuilder("[");
        int count = 0;
        for (String key : keys) {
            if (count >= 12) {
                result.append(",...");
                break;
            }
            if (count > 0) result.append(",");
            String safe = key == null ? "" : key.replaceAll("[^A-Za-z0-9_.-]", "_");
            result.append(safe.substring(0, Math.min(safe.length(), 40)));
            count++;
        }
        return result.append("]").toString();
    }

    private static String diagnosticMethod(Object value, int maxLength) {
        if (!(value instanceof String)) return "unavailable";
        String text = ((String) value).replaceAll("[^A-Za-z0-9 _.,:;()/()-]", "_").trim();
        return text.substring(0, Math.min(text.length(), maxLength));
    }

    private static String diagnosticText(Object value, int maxLength) {
        if (!(value instanceof String)) return "unavailable";
        String text = ((String) value).replaceAll("[^A-Za-z0-9 _.,:;()-]", "_").trim();
        return text.substring(0, Math.min(text.length(), maxLength));
    }

    private static String diagnosticValue(Object value) {
        if (value == null) return "null";
        if (value instanceof Number || value instanceof Boolean) return value.toString();
        if (value instanceof String) {
            String text = (String) value;
            return "string:" + text.substring(0, Math.min(text.length(), 32));
        }
        return value.getClass().getSimpleName();
    }

    static void requireSupportedProtocolVersion(List<?> supportedVersions) {
        if (supportedVersions == null || !supportedVersions.contains(PROTOCOL_VERSION)) {
            throw new IllegalStateException("MCP server does not support the required protocol version");
        }
    }

    static void requireServerIdentity(String name, String version) {
        if (!SERVER_NAME.equals(name) || !SERVER_VERSION.equals(version)) {
            throw new IllegalStateException("MCP server identity does not match the expected read-only server");
        }
    }

    static void requireMatchingServerIdentity(
            String name, String version, String expectedName, String expectedVersion) {
        if (name == null || version == null ||
                !name.equals(expectedName) || !version.equals(expectedVersion)) {
            throw new IllegalStateException("MCP server identity changed during the handshake");
        }
    }

    static void requireCompleteResultType(String resultType) {
        if (!"complete".equals(resultType)) {
            throw new IllegalStateException("MCP response is not a complete result");
        }
    }

    static void requireExclusiveResponsePayload(boolean hasResult, boolean hasError) {
        if (hasResult == hasError) {
            throw new IllegalStateException("MCP response must contain exactly one of result or error");
        }
    }

    static void requireRpcError(Object code, Object message) {
        if (!(code instanceof Number) || !(message instanceof String) ||
                ((String) message).trim().isEmpty()) {
            throw new IllegalStateException("MCP returned a malformed JSON-RPC error object");
        }
        Number numericCode = (Number) code;
        if (!Double.isFinite(numericCode.doubleValue()) ||
                numericCode.doubleValue() != numericCode.longValue()) {
            throw new IllegalStateException("MCP returned a non-integer JSON-RPC error code");
        }
    }

    static void requireReadOnlyToolName(String name) {
        if (name == null || !ALL_READ_ONLY_TOOL_NAMES.contains(name)) {
            throw new IllegalArgumentException("MCP tool is not in the fixed read-only allowlist");
        }
    }

    static void requireAssistantToolName(String name) {
        if (name == null || !(FULL_ASSISTANT_WITH_SMART_TEST_TOOL_NAMES.contains(name) ||
                FULL_ASSISTANT_LEGACY_WITH_SMART_TEST_TOOL_NAMES.contains(name) ||
                FULL_ASSISTANT_TOOL_NAMES.contains(name) ||
                FULL_ASSISTANT_LEGACY_TOOL_NAMES.contains(name) ||
                WORKSPACE_WITH_SMART_AND_BUILD_STATUS_TOOL_NAMES.contains(name) ||
                WORKSPACE_WITH_SMART_TEST_TOOL_NAMES.contains(name) ||
                BASE_WITH_SMART_AND_BUILD_STATUS_TOOL_NAMES.contains(name) ||
                BASE_WITH_SMART_TEST_TOOL_NAMES.contains(name) ||
                BASE_WITH_BUILD_STATUS_TOOL_NAMES.contains(name) ||
                WORKSPACE_WITH_BUILD_STATUS_TOOL_NAMES.contains(name) ||
                ALL_ASSISTANT_TOOL_NAMES.contains(name) ||
                BUILD_START_TOOL_NAME.equals(name) ||
                BUILD_ARTIFACT_TRANSFER_TOOL_NAME.equals(name) ||
                WEB_SEARCH_TOOL_NAME.equals(name))) {
            throw new IllegalArgumentException("MCP tool is not in the fixed native assistant allowlist");
        }
    }

    private static Set<String> withBuildStart(Set<String> profile) {
        Set<String> result = new HashSet<>(profile);
        result.add(BUILD_START_TOOL_NAME);
        return result;
    }

    private static Set<String> withArtifactTransfer(Set<String> profile) {
        Set<String> result = new HashSet<>(profile);
        result.add(BUILD_ARTIFACT_TRANSFER_TOOL_NAME);
        return result;
    }

    private static Set<String> withBuildStartAndArtifactTransfer(Set<String> profile) {
        Set<String> result = withBuildStart(profile);
        result.add(BUILD_ARTIFACT_TRANSFER_TOOL_NAME);
        return result;
    }

    static void requireToolCatalogue(List<String> names) {
        if (names == null) {
            throw new IllegalStateException("MCP tool catalogue is missing");
        }
        Set<String> actual = new HashSet<>();
        for (String name : names) {
            if (name == null || name.trim().isEmpty() || !actual.add(name)) {
                throw new IllegalStateException("MCP tool catalogue contains an invalid or duplicate tool name");
            }
        }
        // Web search is an optional, fixed assistant capability. Validate the
        // remaining catalogue against the existing exact profiles so it cannot
        // become a route for admitting any other unexpected tool.
        if (actual.remove(WEB_SEARCH_TOOL_NAME)) {
            requireToolCatalogue(new java.util.ArrayList<>(actual));
            return;
        }
        Set<String> base = new HashSet<>(ASSISTANT_BASE_TOOL_NAMES);
        Set<String> workspace = new HashSet<>(ALL_ASSISTANT_TOOL_NAMES);
        Set<String> baseWithSmart = new HashSet<>(BASE_WITH_SMART_TEST_TOOL_NAMES);
        Set<String> baseWithBuild = new HashSet<>(BASE_WITH_BUILD_STATUS_TOOL_NAMES);
        Set<String> baseWithSmartAndBuild = new HashSet<>(BASE_WITH_SMART_AND_BUILD_STATUS_TOOL_NAMES);
        Set<String> workspaceWithSmart = new HashSet<>(WORKSPACE_WITH_SMART_TEST_TOOL_NAMES);
        Set<String> workspaceWithBuild = new HashSet<>(WORKSPACE_WITH_BUILD_STATUS_TOOL_NAMES);
        Set<String> workspaceWithSmartAndBuild = new HashSet<>(WORKSPACE_WITH_SMART_AND_BUILD_STATUS_TOOL_NAMES);
        Set<String> fullLegacy = new HashSet<>(FULL_ASSISTANT_LEGACY_TOOL_NAMES);
        Set<String> fullLegacyWithSmart = new HashSet<>(FULL_ASSISTANT_LEGACY_WITH_SMART_TEST_TOOL_NAMES);
        Set<String> full = new HashSet<>(FULL_ASSISTANT_TOOL_NAMES);
        Set<String> fullWithSmart = new HashSet<>(FULL_ASSISTANT_WITH_SMART_TEST_TOOL_NAMES);
        Set<String> fullWithSmartAndBuildStart =
                new HashSet<>(FULL_ASSISTANT_WITH_SMART_TEST_AND_BUILD_START_TOOL_NAMES);
        boolean acceptedBuildStartProfile = false;
        for (Set<String> profile : Arrays.asList(base, baseWithSmart, baseWithBuild,
                baseWithSmartAndBuild, workspace, workspaceWithSmart, workspaceWithBuild,
                workspaceWithSmartAndBuild, fullLegacy, fullLegacyWithSmart, full, fullWithSmart)) {
            if (actual.equals(withBuildStart(profile))) {
                acceptedBuildStartProfile = true;
                break;
            }
        }
        boolean acceptedArtifactTransferProfile = false;
        for (Set<String> profile : Arrays.asList(workspace, workspaceWithSmart, workspaceWithBuild,
                workspaceWithSmartAndBuild, fullLegacy, fullLegacyWithSmart, full, fullWithSmart)) {
            if (actual.equals(withArtifactTransfer(profile)) ||
                    actual.equals(withBuildStartAndArtifactTransfer(profile))) {
                acceptedArtifactTransferProfile = true;
                break;
            }
        }
        if (!acceptedBuildStartProfile && !acceptedArtifactTransferProfile &&
                !actual.equals(new HashSet<>(WORKSPACE_WITH_SMART_TEST_AND_BUILD_START_AND_ARTIFACT_TRANSFER_TOOL_NAMES)) &&
                !actual.equals(base) && !actual.equals(baseWithSmart) &&
                !actual.equals(baseWithBuild) && !actual.equals(baseWithSmartAndBuild) &&
                !actual.equals(workspace) && !actual.equals(workspaceWithSmart) &&
                !actual.equals(workspaceWithBuild) && !actual.equals(workspaceWithSmartAndBuild) &&
                !actual.equals(fullLegacy) && !actual.equals(fullLegacyWithSmart) &&
                !actual.equals(full) && !actual.equals(fullWithSmart)) {
            throw new IllegalStateException("MCP tool catalogue differs from the approved native assistant profiles");
        }
    }
}
