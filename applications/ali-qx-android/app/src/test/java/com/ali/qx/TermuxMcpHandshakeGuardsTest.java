package com.ali.qx;

import static org.junit.Assert.assertThrows;

import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public final class TermuxMcpHandshakeGuardsTest {
    @Test public void acceptsExactJsonRpcIdentity() {
        TermuxMcpHandshakeGuards.requireResponseIdentity("2.0", 1, 1);
        TermuxMcpHandshakeGuards.requireResponseIdentity("2.0", 2L, 2);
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
        TermuxMcpHandshakeGuards.requireServerIdentity("ali-qx-ai-readonly-mcp", "0.1.0");
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireServerIdentity("other-server", "0.1.0"));
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireServerIdentity("ali-qx-ai-readonly-mcp", ""));
    }

    @Test public void requiresDiscoverAndToolsListServerIdentityToMatch() {
        TermuxMcpHandshakeGuards.requireMatchingServerIdentity(
                "ali-qx-ai-readonly-mcp", "0.1.0",
                "ali-qx-ai-readonly-mcp", "0.1.0");
        assertThrows(IllegalStateException.class, () ->
                TermuxMcpHandshakeGuards.requireMatchingServerIdentity(
                        "other-server", "0.1.0",
                        "ali-qx-ai-readonly-mcp", "0.1.0"));
        assertThrows(IllegalStateException.class, () ->
                TermuxMcpHandshakeGuards.requireMatchingServerIdentity(
                        "ali-qx-ai-readonly-mcp", "0.2.0",
                        "ali-qx-ai-readonly-mcp", "0.1.0"));
        assertThrows(IllegalStateException.class, () ->
                TermuxMcpHandshakeGuards.requireMatchingServerIdentity(
                        null, "0.1.0", "ali-qx-ai-readonly-mcp", "0.1.0"));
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

    @Test public void acceptsTheAssistantServerIdentityOnlyWhenExact() {
        TermuxMcpHandshakeGuards.requireAssistantServerIdentity(
                TermuxMcpHandshakeGuards.ASSISTANT_SERVER_NAME,
                TermuxMcpHandshakeGuards.SERVER_VERSION);
        assertThrows(IllegalStateException.class, () ->
                TermuxMcpHandshakeGuards.requireAssistantServerIdentity(
                        TermuxMcpHandshakeGuards.SERVER_NAME,
                        TermuxMcpHandshakeGuards.SERVER_VERSION));
    }

    @Test public void acceptsExactAssistantToolProfilesWithOptionalRepairExecution() {
        TermuxMcpHandshakeGuards.requireAssistantToolCatalogue(
                TermuxMcpHandshakeGuards.BASE_ASSISTANT_TOOL_NAMES);
        TermuxMcpHandshakeGuards.requireAssistantToolCatalogue(
                TermuxMcpHandshakeGuards.ALL_ASSISTANT_READ_TOOL_NAMES);
        TermuxMcpHandshakeGuards.requireAssistantToolCatalogue(
                TermuxMcpHandshakeGuards.ALL_ASSISTANT_TOOL_NAMES);
    }

    @Test public void rejectsUnexpectedOrDuplicateAssistantTools() {
        java.util.ArrayList<String> duplicate =
                new java.util.ArrayList<>(TermuxMcpHandshakeGuards.ALL_ASSISTANT_READ_TOOL_NAMES);
        duplicate.add(duplicate.get(0));
        assertThrows(IllegalStateException.class, () ->
                TermuxMcpHandshakeGuards.requireAssistantToolCatalogue(duplicate));
        java.util.ArrayList<String> unexpected =
                new java.util.ArrayList<>(TermuxMcpHandshakeGuards.ALL_ASSISTANT_READ_TOOL_NAMES);
        unexpected.set(0, "qx_android_build_debug_start");
        assertThrows(IllegalStateException.class, () ->
                TermuxMcpHandshakeGuards.requireAssistantToolCatalogue(unexpected));
    }

    @Test public void assistantToolNameGuardExcludesBuildAndShellTools() {
        TermuxMcpHandshakeGuards.requireAssistantToolName("qx_repair_execute");
        TermuxMcpHandshakeGuards.requireAssistantToolName("qx_repair_preview");
        assertThrows(IllegalArgumentException.class, () ->
                TermuxMcpHandshakeGuards.requireAssistantToolName("qx_android_build_debug_start"));
        assertThrows(IllegalArgumentException.class, () ->
                TermuxMcpHandshakeGuards.requireAssistantToolName("qx_shell_execute"));
    }

    @Test public void acceptsExactlyTheSixApprovedTools() {
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.REQUIRED_TOOL_NAMES);
    }

    @Test public void acceptsTheTenToolWorkspaceReadOnlyProfile() {
        TermuxMcpHandshakeGuards.requireToolCatalogue(
                TermuxMcpHandshakeGuards.ALL_READ_ONLY_TOOL_NAMES);
    }

    @Test public void rejectsMissingTool() {
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireToolCatalogue(
                        TermuxMcpHandshakeGuards.REQUIRED_TOOL_NAMES.subList(0, 5)));
    }

    @Test public void rejectsUnexpectedTool() {
        java.util.List<String> names = new java.util.ArrayList<>(
                TermuxMcpHandshakeGuards.REQUIRED_TOOL_NAMES);
        names.set(5, "qx_repair_execute");
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireToolCatalogue(names));
    }

    @Test public void rejectsDuplicateTool() {
        java.util.List<String> names = new java.util.ArrayList<>(
                TermuxMcpHandshakeGuards.REQUIRED_TOOL_NAMES);
        names.set(5, names.get(0));
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireToolCatalogue(names));
    }

    @Test public void rejectsEmptyToolCatalogue() {
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpHandshakeGuards.requireToolCatalogue(Collections.emptyList()));
    }
}
