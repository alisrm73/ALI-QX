package com.ali.qx;

import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public final class TermuxMcpHandshakeGuardsTest {
    @Test public void acceptsExactJsonRpcIdentity() {
        TermuxMcpHandshakeGuards.requireResponseIdentity("2.0", 1, 1);
        TermuxMcpHandshakeGuards.requireResponseIdentity("2.0", 2L, 2);
    }

    @Test public void identityFailureIncludesSafeFieldDiagnostics() {
        IllegalStateException error = assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireResponseIdentity(
                        "2.0", null, 3, false, false,
                        Arrays.asList("jsonrpc", "result", "unexpected secret field")));
        assertTrue(error.getMessage().contains("jsonrpc=string:2.0"));
        assertTrue(error.getMessage().contains("responseId=null"));
        assertTrue(error.getMessage().contains("responseIdPresent=false"));
        assertTrue(error.getMessage().contains("responseIdNull=false"));
        assertTrue(error.getMessage().contains("responseKeys=[jsonrpc,result,unexpected_secret_field]"));
        assertTrue(error.getMessage().contains("expectedId=3"));
    }

    @Test public void distinguishesExplicitJsonNullIdFromMissingId() {
        IllegalStateException error = assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireResponseIdentity(
                        "2.0", null, 3, true, true, Arrays.asList("jsonrpc", "id", "result")));
        assertTrue(error.getMessage().contains("responseIdPresent=true"));
        assertTrue(error.getMessage().contains("responseIdNull=true"));
        assertTrue(error.getMessage().contains("responseKeys=[jsonrpc,id,result]"));
    }

    @Test public void missingIdDiagnosticIncludesSafeRequestAndRpcErrorDetails() {
        IllegalStateException error = assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireResponseIdentity(
                        "2.0", null, 3, false, false,
                        Arrays.asList("jsonrpc", "error"),
                        "tools/call", true, true, -32600,
                        "Invalid request: invalid input with private/value"));
        assertTrue(error.getMessage().contains("requestMethod=tools/call"));
        assertTrue(error.getMessage().contains("requestIdPresent=true"));
        assertTrue(error.getMessage().contains("requestMetaValid=true"));
        assertTrue(error.getMessage().contains("errorCode=-32600"));
        assertTrue(error.getMessage().contains("errorMessage=Invalid request: invalid input with private_value"));
        assertTrue(!error.getMessage().contains("private/value"));
    }

    @Test public void allowsOnlyIdlessJsonRpcParseErrorToReachErrorHandler() {
        TermuxMcpHandshakeGuards.requireResponseIdentity(
                "2.0", null, 3, false, false,
                Arrays.asList("jsonrpc", "error"), "tools/call", true, true,
                -32700, "Parse error");
        TermuxMcpHandshakeGuards.requireRpcError(-32700, "Parse error");
    }

    @Test public void rejectsIdlessNonParseJsonRpcErrors() {
        assertThrows(IllegalStateException.class, () ->
                TermuxMcpHandshakeGuards.requireResponseIdentity(
                        "2.0", null, 3, false, false,
                        Arrays.asList("jsonrpc", "error"), "tools/call", true, true,
                        -32600, "Invalid request"));
    }

    @Test public void rejectsStringJsonRpcId() {
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireResponseIdentity("2.0", "1", 1));
    }

    @Test public void rejectsMismatchedJsonRpcId() {
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireResponseIdentity("2.0", 2, 1));
    }

    @Test public void rejectsWrongJsonRpcVersion() {
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireResponseIdentity("1.0", 1, 1));
    }

    @Test public void requiresAdvertisedProtocolVersion() {
        TermuxMcpHandshakeGuards.requireSupportedProtocolVersion(
                Arrays.asList("2025-11-25", "2026-07-28"));
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireSupportedProtocolVersion(
                        Collections.singletonList("2025-11-25")));
    }

    @Test public void requiresExpectedServerIdentity() {
        TermuxMcpHandshakeGuards.requireServerIdentity("ali-qx-ai-assistant-mcp", "0.1.0");
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireServerIdentity("other-server", "0.1.0"));
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireServerIdentity("ali-qx-ai-assistant-mcp", ""));
    }

    @Test public void requiresDiscoverAndToolsListServerIdentityToMatch() {
        TermuxMcpHandshakeGuards.requireMatchingServerIdentity(
                "ali-qx-ai-assistant-mcp", "0.1.0",
                "ali-qx-ai-assistant-mcp", "0.1.0");
        assertThrows(IllegalStateException.class, () ->
                TermuxMcpHandshakeGuards.requireMatchingServerIdentity(
                        "other-server", "0.1.0",
                        "ali-qx-ai-assistant-mcp", "0.1.0"));
        assertThrows(IllegalStateException.class, () ->
                TermuxMcpHandshakeGuards.requireMatchingServerIdentity(
                        "ali-qx-ai-assistant-mcp", "0.2.0",
                        "ali-qx-ai-assistant-mcp", "0.1.0"));
        assertThrows(IllegalStateException.class, () ->
                TermuxMcpHandshakeGuards.requireMatchingServerIdentity(
                        null, "0.1.0", "ali-qx-ai-assistant-mcp", "0.1.0"));
    }

    @Test public void requiresCompleteResultType() {
        TermuxMcpHandshakeGuards.requireCompleteResultType("complete");
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireCompleteResultType("partial"));
    }

    @Test public void requiresExactlyOneResponsePayload() {
        TermuxMcpHandshakeGuards.requireExclusiveResponsePayload(true, false);
        TermuxMcpHandshakeGuards.requireExclusiveResponsePayload(false, true);
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireExclusiveResponsePayload(false, false));
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireExclusiveResponsePayload(true, true));
    }

    @Test public void validatesJsonRpcErrorShape() {
        TermuxMcpHandshakeGuards.requireRpcError(-32600, "Invalid request");
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireRpcError("bad", "Invalid request"));
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireRpcError(-32600, ""));
    }

    @Test public void allowsOnlyTheSixReadOnlyToolNamesForExecution() {
        for (String name : TermuxMcpHandshakeGuards.ALL_READ_ONLY_TOOL_NAMES) {
            TermuxMcpHandshakeGuards.requireReadOnlyToolName(name);
        }
        assertThrows(IllegalArgumentException.class,
                () -> TermuxMcpHandshakeGuards.requireReadOnlyToolName("qx_repair_execute"));
        assertThrows(IllegalArgumentException.class,
                () -> TermuxMcpHandshakeGuards.requireReadOnlyToolName("qx_android_build_debug_start"));
        assertThrows(IllegalArgumentException.class,
                () -> TermuxMcpHandshakeGuards.requireReadOnlyToolName(null));
    }

    @Test public void acceptsSmartTestAssistantProfiles() {
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.BASE_WITH_SMART_TEST_TOOL_NAMES);
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.BASE_WITH_SMART_AND_BUILD_STATUS_TOOL_NAMES);
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.WORKSPACE_WITH_SMART_TEST_TOOL_NAMES);
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.WORKSPACE_WITH_SMART_AND_BUILD_STATUS_TOOL_NAMES);
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.FULL_ASSISTANT_WITH_SMART_TEST_TOOL_NAMES);
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.FULL_ASSISTANT_WITH_SMART_TEST_AND_BUILD_START_TOOL_NAMES);
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.FULL_ASSISTANT_WITH_SMART_TEST_AND_BUILD_START_AND_ARTIFACT_TRANSFER_TOOL_NAMES);
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.WORKSPACE_WITH_SMART_TEST_AND_BUILD_START_AND_ARTIFACT_TRANSFER_TOOL_NAMES);
        java.util.List<String> invalidBase = new java.util.ArrayList<>(
                TermuxMcpHandshakeGuards.ASSISTANT_BASE_TOOL_NAMES);
        invalidBase.add(TermuxMcpHandshakeGuards.BUILD_ARTIFACT_TRANSFER_TOOL_NAME);
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireToolCatalogue(invalidBase));
        TermuxMcpHandshakeGuards.requireAssistantToolName("qx_smart_test");
        TermuxMcpHandshakeGuards.requireAssistantToolName(
                TermuxMcpHandshakeGuards.BUILD_ARTIFACT_TRANSFER_TOOL_NAME);
    }

    @Test public void acceptsOptionalWebSearchOnlyInExactAssistantProfiles() {
        java.util.List<String> baseWithSearch = new java.util.ArrayList<>(
                TermuxMcpHandshakeGuards.ASSISTANT_BASE_TOOL_NAMES);
        baseWithSearch.add(TermuxMcpHandshakeGuards.WEB_SEARCH_TOOL_NAME);
        TermuxMcpHandshakeGuards.requireToolCatalogue(baseWithSearch);

        java.util.List<String> workspaceWithSearch = new java.util.ArrayList<>(
                TermuxMcpHandshakeGuards.ALL_ASSISTANT_TOOL_NAMES);
        workspaceWithSearch.add(TermuxMcpHandshakeGuards.WEB_SEARCH_TOOL_NAME);
        TermuxMcpHandshakeGuards.requireToolCatalogue(workspaceWithSearch);

        java.util.List<String> buildAndTransferWithSearch = new java.util.ArrayList<>(
                TermuxMcpHandshakeGuards.WORKSPACE_WITH_SMART_TEST_AND_BUILD_START_AND_ARTIFACT_TRANSFER_TOOL_NAMES);
        buildAndTransferWithSearch.add(TermuxMcpHandshakeGuards.WEB_SEARCH_TOOL_NAME);
        TermuxMcpHandshakeGuards.requireToolCatalogue(buildAndTransferWithSearch);
    }

    @Test public void allowsOnlyTheExactWebSearchAssistantToolName() {
        TermuxMcpHandshakeGuards.requireAssistantToolName(
                TermuxMcpHandshakeGuards.WEB_SEARCH_TOOL_NAME);
        assertThrows(IllegalArgumentException.class,
                () -> TermuxMcpHandshakeGuards.requireAssistantToolName("qx_web_search_any_url"));
        assertThrows(IllegalArgumentException.class,
                () -> TermuxMcpHandshakeGuards.requireAssistantToolName("qx_shell"));
    }

    @Test public void webSearchDoesNotExpandTheSeparateReadOnlyToolProfile() {
        assertThrows(IllegalArgumentException.class,
                () -> TermuxMcpHandshakeGuards.requireReadOnlyToolName(
                        TermuxMcpHandshakeGuards.WEB_SEARCH_TOOL_NAME));
    }

    @Test public void rejectsUnexpectedToolEvenWhenWebSearchIsPresent() {
        java.util.List<String> names = new java.util.ArrayList<>(
                TermuxMcpHandshakeGuards.ASSISTANT_BASE_TOOL_NAMES);
        names.add(TermuxMcpHandshakeGuards.WEB_SEARCH_TOOL_NAME);
        names.add("qx_unapproved_network_tool");
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireToolCatalogue(names));
    }

    @Test public void acceptsTheTenToolNativeAssistantProfile() {
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.ASSISTANT_BASE_TOOL_NAMES);
    }

    @Test public void acceptsTheFourteenToolWorkspaceAssistantProfile() {
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.ALL_ASSISTANT_TOOL_NAMES);
    }

    @Test public void acceptsTheTwelveToolBuildStatusProfile() {
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.BASE_WITH_BUILD_STATUS_TOOL_NAMES);
    }

    @Test public void acceptsTheSixteenToolWorkspaceBuildStatusProfile() {
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.WORKSPACE_WITH_BUILD_STATUS_TOOL_NAMES);
    }

    @Test public void acceptsTheFifteenToolLegacyRepairAssistantProfile() {
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.FULL_ASSISTANT_LEGACY_TOOL_NAMES);
    }

    @Test public void acceptsTheSeventeenToolRepairAssistantProfile() {
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.FULL_ASSISTANT_TOOL_NAMES);
    }

    @Test public void allowsRepairOnlyInTheAssistantCatalogue() {
        TermuxMcpHandshakeGuards.requireAssistantToolName("qx_repair_execute");
        TermuxMcpHandshakeGuards.requireAssistantToolName("qx_android_build_debug_latest");
        TermuxMcpHandshakeGuards.requireAssistantToolName("qx_android_build_debug_status");
        assertThrows(IllegalArgumentException.class,
                () -> TermuxMcpHandshakeGuards.requireReadOnlyToolName("qx_repair_execute"));
        TermuxMcpHandshakeGuards.requireAssistantToolName("qx_android_build_debug_start");
        TermuxMcpHandshakeGuards.requireAssistantToolName(
                TermuxMcpHandshakeGuards.BUILD_ARTIFACT_TRANSFER_TOOL_NAME);
    }

    @Test public void rejectsMissingTool() {
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireToolCatalogue(
                        TermuxMcpHandshakeGuards.ASSISTANT_BASE_TOOL_NAMES.subList(0, 9)));
    }

    @Test public void rejectsUnexpectedTool() {
        java.util.List<String> names = new java.util.ArrayList<>(
                TermuxMcpHandshakeGuards.ASSISTANT_BASE_TOOL_NAMES);
        names.set(5, "qx_repair_execute");
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireToolCatalogue(names));
    }

    @Test public void rejectsDuplicateTool() {
        java.util.List<String> names = new java.util.ArrayList<>(
                TermuxMcpHandshakeGuards.ASSISTANT_BASE_TOOL_NAMES);
        names.set(5, names.get(0));
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireToolCatalogue(names));
    }

    @Test public void rejectsEmptyToolCatalogue() {
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireToolCatalogue(Collections.emptyList()));
    }
}
