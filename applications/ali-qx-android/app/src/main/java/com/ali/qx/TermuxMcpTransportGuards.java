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
        int actualLength = stdout.getBytes(StandardCharsets.UTF_8).length;
        if (originalLength != null && originalLength != actualLength) {
            throw new IllegalStateException("استجابة MCP اقتُطعت بسبب حد نقل Termux؛ لم تُقبل النتيجة");
        }
        if (actualLength > maxBytes) {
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
