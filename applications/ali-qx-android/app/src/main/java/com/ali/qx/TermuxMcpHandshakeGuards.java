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
    static final List<String> REQUIRED_TOOL_NAMES = Collections.unmodifiableList(Arrays.asList(
            "qx_environment_list",
            "qx_android_toolchain_probe",
            "qx_project_list",
            "qx_project_select",
            "qx_project_manifest_validate",
            "qx_project_diagnose"
    ));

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
        if (name == null || !REQUIRED_TOOL_NAMES.contains(name)) {
            throw new IllegalArgumentException("MCP tool is not in the fixed read-only allowlist");
        }
    }

    static void requireToolCatalogue(List<String> names) {
        if (names == null || names.size() != REQUIRED_TOOL_NAMES.size()) {
            throw new IllegalStateException("MCP tool catalogue does not contain exactly the approved six tools");
        }
        Set<String> actual = new HashSet<>();
        for (String name : names) {
            if (name == null || name.trim().isEmpty() || !actual.add(name)) {
                throw new IllegalStateException("MCP tool catalogue contains an invalid or duplicate tool name");
            }
        }
        if (!actual.equals(new HashSet<>(REQUIRED_TOOL_NAMES))) {
            throw new IllegalStateException("MCP tool catalogue differs from the approved read-only allowlist");
        }
    }
}
