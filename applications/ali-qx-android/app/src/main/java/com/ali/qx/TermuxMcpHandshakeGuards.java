package com.ali.qx;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Strict, Android-independent validation for the ALI-QX mobile MCP handshake. */
final class TermuxMcpHandshakeGuards {
    static final String PROTOCOL_VERSION = "2026-07-28";
    static final String SERVER_NAME = "ali-qx-ai-readonly-mcp";
    static final String SERVER_VERSION = "0.1.0";
    static final String ASSISTANT_SERVER_NAME = "ali-qx-ai-assistant-mcp";
    static final List<String> BASE_ASSISTANT_TOOL_NAMES = Collections.unmodifiableList(Arrays.asList(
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
    static final String REPAIR_EXECUTE_TOOL_NAME = "qx_repair_execute";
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

    static final List<String> ALL_ASSISTANT_READ_TOOL_NAMES;
    static final List<String> ALL_ASSISTANT_TOOL_NAMES;

    static {
        java.util.ArrayList<String> readNames = new java.util.ArrayList<>(BASE_ASSISTANT_TOOL_NAMES);
        readNames.addAll(WORKSPACE_READ_TOOL_NAMES);
        ALL_ASSISTANT_READ_TOOL_NAMES = Collections.unmodifiableList(readNames);
        java.util.ArrayList<String> allNames = new java.util.ArrayList<>(readNames);
        allNames.add(REPAIR_EXECUTE_TOOL_NAME);
        ALL_ASSISTANT_TOOL_NAMES = Collections.unmodifiableList(allNames);
    }

    private TermuxMcpHandshakeGuards() { }

    static void requireResponseIdentity(String jsonrpc, Object responseId, int expectedId) {
        if (!"2.0".equals(jsonrpc) || !(responseId instanceof Number)) {
            throw new IllegalStateException("MCP returned an invalid JSON-RPC response identity");
        }
        Number number = (Number) responseId;
        if (number.doubleValue() != expectedId || number.longValue() != expectedId) {
            throw new IllegalStateException("MCP returned a response with an unexpected JSON-RPC id");
        }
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

    static void requireAssistantServerIdentity(String name, String version) {
        if (!ASSISTANT_SERVER_NAME.equals(name) || !SERVER_VERSION.equals(version)) {
            throw new IllegalStateException("MCP server identity does not match the expected assistant server");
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
        if (name == null || !ALL_ASSISTANT_TOOL_NAMES.contains(name)) {
            throw new IllegalArgumentException("MCP tool is not in the fixed assistant allowlist");
        }
    }

    static void requireAssistantToolCatalogue(List<String> names) {
        if (names == null ||
                (names.size() != BASE_ASSISTANT_TOOL_NAMES.size() &&
                 names.size() != ALL_ASSISTANT_READ_TOOL_NAMES.size() &&
                 names.size() != ALL_ASSISTANT_TOOL_NAMES.size())) {
            throw new IllegalStateException("MCP assistant tool catalogue does not match an approved profile");
        }
        Set<String> actual = new HashSet<>();
        for (String name : names) {
            if (name == null || name.trim().isEmpty() || !actual.add(name)) {
                throw new IllegalStateException("MCP assistant tool catalogue contains an invalid or duplicate name");
            }
        }
        Set<String> base = new HashSet<>(BASE_ASSISTANT_TOOL_NAMES);
        Set<String> read = new HashSet<>(ALL_ASSISTANT_READ_TOOL_NAMES);
        Set<String> execute = new HashSet<>(ALL_ASSISTANT_TOOL_NAMES);
        if (!actual.equals(base) && !actual.equals(read) && !actual.equals(execute)) {
            throw new IllegalStateException("MCP assistant tool catalogue differs from the approved profiles");
        }
    }

    static void requireToolCatalogue(List<String> names) {
        if (names == null ||
                (names.size() != REQUIRED_TOOL_NAMES.size() &&
                 names.size() != ALL_READ_ONLY_TOOL_NAMES.size())) {
            throw new IllegalStateException("MCP tool catalogue does not match an approved read-only profile");
        }
        Set<String> actual = new HashSet<>();
        for (String name : names) {
            if (name == null || name.trim().isEmpty() || !actual.add(name)) {
                throw new IllegalStateException("MCP tool catalogue contains an invalid or duplicate tool name");
            }
        }
        Set<String> readOnly = new HashSet<>(REQUIRED_TOOL_NAMES);
        Set<String> workspace = new HashSet<>(ALL_READ_ONLY_TOOL_NAMES);
        if (!actual.equals(readOnly) && !actual.equals(workspace)) {
            throw new IllegalStateException("MCP tool catalogue differs from the approved read-only profiles");
        }
    }
}
