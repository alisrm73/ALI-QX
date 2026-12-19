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

    @Test public void waitReturnsCompletedResult() throws Exception {
        assertEquals("ok", TermuxMcpTransportGuards.await(
                CompletableFuture.completedFuture("ok"), 1, TimeUnit.SECONDS));
    }

    @Test public void waitTimesOutWithoutWaitingForProductionTimeout() {
        assertThrows(java.util.concurrent.TimeoutException.class,
                () -> TermuxMcpTransportGuards.await(new CompletableFuture<>(), 1, TimeUnit.MILLISECONDS));
    }
}
