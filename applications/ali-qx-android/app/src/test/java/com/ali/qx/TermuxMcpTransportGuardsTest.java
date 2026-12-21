package com.ali.qx;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.Test;

public final class TermuxMcpTransportGuardsTest {
    @Test public void requestLimitCountsUtf8Bytes() {
        byte[] accepted = TermuxMcpTransportGuards.requireRequestWithinLimit("مرحبا", 10);
        assertArrayEquals("مرحبا".getBytes(StandardCharsets.UTF_8), accepted);
        assertThrows(IllegalArgumentException.class,
                () -> TermuxMcpTransportGuards.requireRequestWithinLimit("مرحبا", 9));
    }

    @Test public void responseWithinLimitIsAccepted() {
        assertEquals("{\"jsonrpc\":\"2.0\"}",
                TermuxMcpTransportGuards.requireResponseWithinLimit("{\"jsonrpc\":\"2.0\"}", 17, 32));
    }

    @Test public void truncatedResponseIsRejected() {
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpTransportGuards.requireResponseWithinLimit("partial", 20, 32));
    }

    @Test public void oversizedResponseIsRejected() {
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpTransportGuards.requireResponseWithinLimit("12345", null, 4));
    }

    @Test public void emptyResponseIsRejected() {
        assertThrows(IllegalStateException.class,
                () -> TermuxMcpTransportGuards.requireResponseWithinLimit("  ", null, 32));
    }

    @Test public void transportDiagnosticsContainOnlyBoundedMetadata() {
        String diagnostic = TermuxMcpTransportGuards.safeTransportDiagnostics(128, 12, 0, false, true);
        assertEquals("transportStdoutBytes=128, transportStderrBytes=12, transportExitCode=0, "
                + "transportStdoutTruncated=false, transportStderrTruncated=true", diagnostic);
        org.junit.Assert.assertThrows(IllegalArgumentException.class,
                () -> TermuxMcpTransportGuards.safeTransportDiagnostics(-1, 0, 0, false, false));
    }

    @Test public void mobileInputDiagnosticsExposeOnlyValidatedMetadata() {
        String stderr = "QX_MCP_INPUT_DIAG inputBytes=120 mcpInputBytes=75 lineCount=1 "
                + "invalidJsonLineCount=0 firstInvalidLine=-1 firstInvalidLineBytes=0 firstInvalidByte=none firstLineBytes=75 "
                + "jsonrpc=2.0 method=tools/call idType=number\nsecret-token=hidden";
        assertEquals("mobileInputDiag=inputBytes=120 mcpInputBytes=75 lineCount=1 "
                + "invalidJsonLineCount=0 firstInvalidLine=-1 firstInvalidLineBytes=0 firstInvalidByte=none firstLineBytes=75 "
                + "jsonrpc=2.0 method=tools/call idType=number",
                TermuxMcpTransportGuards.safeMobileInputDiagnostics(stderr));
        assertEquals("mobileInputDiag=invalid",
                TermuxMcpTransportGuards.safeMobileInputDiagnostics(
                        "QX_MCP_INPUT_DIAG inputBytes=1 raw=secret"));
        assertEquals("mobileInputDiag=invalid",
                TermuxMcpTransportGuards.safeMobileInputDiagnostics(
                        "QX_MCP_INPUT_DIAG inputBytes=1 mcpInputBytes=1 lineCount=1 "
                                + "invalidJsonLineCount=1 firstInvalidLine=0 firstInvalidLineBytes=1 "
                                + "firstInvalidByte=0xGG firstLineBytes=1 jsonrpc=2.0 method=tools/call idType=number"));
        assertEquals("mobileInputDiag=missing",
                TermuxMcpTransportGuards.safeMobileInputDiagnostics("ordinary stderr"));
    }

    @Test public void workspaceBridgeDiagnosticsExposeOnlyValidatedMetadata() {
        String stderr = "QX_WORKSPACE_BRIDGE_DIAG config=accepted configErrorType=none "
                + "configErrorCode=none approvalKey=unavailable workspaceTools=4/4\nsecret-token=hidden";
        assertEquals("workspaceBridgeDiag=config=accepted configErrorType=none "
                + "configErrorCode=none approvalKey=unavailable workspaceTools=4/4",
                TermuxMcpTransportGuards.safeWorkspaceBridgeDiagnostics(stderr));
        assertEquals("workspaceBridgeDiag=invalid",
                TermuxMcpTransportGuards.safeWorkspaceBridgeDiagnostics(
                        "QX_WORKSPACE_BRIDGE_DIAG config=accepted token=secret"));
        assertEquals("workspaceBridgeDiag=missing",
                TermuxMcpTransportGuards.safeWorkspaceBridgeDiagnostics("ordinary stderr"));
    }

    @Test public void arabicResponseUsesJavaStringLengthForTransportCheck() {
        String response = "{\"result\":\"مرحبا\"}";
        assertEquals(true, response.getBytes(StandardCharsets.UTF_8).length > response.length());
        assertEquals(response,
                TermuxMcpTransportGuards.requireResponseWithinLimit(response, response.length(), 128));
    }

    @Test public void waitReturnsCompletedResult() throws Exception {
        assertEquals("ok", TermuxMcpTransportGuards.await(
                CompletableFuture.completedFuture("ok"), 1, TimeUnit.SECONDS));
    }

    @Test public void waitTimesOutWithoutWaitingForProductionTimeout() {
        assertThrows(java.util.concurrent.TimeoutException.class,
                () -> TermuxMcpTransportGuards.await(new CompletableFuture<>(), 1, TimeUnit.MILLISECONDS));
    }
}
