package com.ali.qx;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/** Pure-Java guards for the bounded Termux RUN_COMMAND transport. */
final class TermuxMcpTransportGuards {
    private TermuxMcpTransportGuards() { }

    static byte[] requireRequestWithinLimit(String request, int maxBytes) {
        if (request == null) throw new IllegalArgumentException("MCP request is missing");
        if (maxBytes <= 0) throw new IllegalArgumentException("Request limit must be positive");
        byte[] bytes = request.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > maxBytes) {
            throw new IllegalArgumentException("MCP request envelope exceeds the Android transport limit");
        }
        return bytes;
    }

    static String requireResponseWithinLimit(String stdout, Integer originalLength, int maxBytes) {
        if (stdout == null || stdout.trim().isEmpty()) {
            throw new IllegalStateException("لم يُرجع خادم MCP أي استجابة");
        }
        if (maxBytes <= 0) throw new IllegalArgumentException("Response limit must be positive");
        int actualUtf8Bytes = stdout.getBytes(StandardCharsets.UTF_8).length;
        if (originalLength != null && originalLength != stdout.length()) {
            throw new IllegalStateException("استجابة MCP اقتُطعت بسبب حد نقل Termux؛ لم تُقبل النتيجة");
        }
        if (actualUtf8Bytes > maxBytes) {
            throw new IllegalStateException("استجابة MCP تجاوزت الحد الآمن المعتمد في تطبيق Android");
        }
        return stdout;
    }

    static String safeTransportDiagnostics(
            int stdoutBytes, int stderrBytes, int exitCode,
            boolean stdoutTruncated, boolean stderrTruncated) {
        if (stdoutBytes < 0 || stderrBytes < 0) {
            throw new IllegalArgumentException("Transport byte counts must not be negative");
        }
        return "transportStdoutBytes=" + stdoutBytes
                + ", transportStderrBytes=" + stderrBytes
                + ", transportExitCode=" + exitCode
                + ", transportStdoutTruncated=" + stdoutTruncated
                + ", transportStderrTruncated=" + stderrTruncated;
    }

    static String safeMobileInputDiagnostics(String stderr) {
        if (stderr == null) return "mobileInputDiag=missing";
        String prefix = "QX_MCP_INPUT_DIAG ";
        for (String line : stderr.split("\\r?\\n")) {
            if (!line.startsWith(prefix)) continue;
            String fields = line.substring(prefix.length());
            if (fields.matches("inputBytes=\\d{1,7} mcpInputBytes=\\d{1,7} lineCount=\\d{1,4} invalidJsonLineCount=\\d{1,4} firstInvalidLine=-?\\d{1,4} firstInvalidLineBytes=\\d{1,7} firstInvalidByte=(0x[0-9a-f]{2}|none) firstLineBytes=\\d{1,7} jsonrpc=(2\\.0|other|missing) method=([A-Za-z][A-Za-z0-9/_-]{0,39}|missing) idType=(number|string|null|missing|other)")) {
                return "mobileInputDiag=" + fields;
            }
            return "mobileInputDiag=invalid";
        }
        return "mobileInputDiag=missing";
    }

    static String safeWorkspaceBridgeDiagnostics(String stderr) {
        if (stderr == null) return "workspaceBridgeDiag=missing";
        String prefix = "QX_WORKSPACE_BRIDGE_DIAG ";
        for (String line : stderr.split("\\r?\\n")) {
            if (!line.startsWith(prefix)) continue;
            String fields = line.substring(prefix.length());
            if (fields.matches("config=(absent|accepted|rejected|pending) "
                    + "configErrorType=(none|TypeError|Error) "
                    + "configErrorCode=(none|[A-Z0-9_]{1,64}) "
                    + "approvalKey=(not-requested|available|unavailable) "
                    + "workspaceTools=[0-4]/4")) {
                return "workspaceBridgeDiag=" + fields;
            }
            return "workspaceBridgeDiag=invalid";
        }
        return "workspaceBridgeDiag=missing";
    }

    static <T> T await(CompletableFuture<T> future, long timeout, TimeUnit unit)
            throws java.util.concurrent.ExecutionException,
                   InterruptedException,
                   java.util.concurrent.TimeoutException {
        if (future == null || unit == null || timeout <= 0) {
            throw new IllegalArgumentException("Invalid Termux MCP wait configuration");
        }
        return future.get(timeout, unit);
    }
}
