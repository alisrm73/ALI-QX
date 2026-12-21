import { pathToFileURL } from "node:url";
import { TextDecoder } from "node:util";
import {
  QX_ASSISTANT_BRIDGE_V2_MAX_PENDING_MS,
  parseAssistantBridgeV2Envelope,
  validateAssistantBridgeV2Envelope,
  digestAssistantBridgeV2Proposal
} from "./ai-assistant-bridge-v2-protocol.js";
import { createQXTextAssistantRuntime } from "./ai-assistant-text-runtime.js";

const MAX_INPUT_BYTES = 128 * 1024;
const MAX_OUTPUT_BYTES = 128 * 1024;
const MAX_CONVERSATION_RESPONSE_BYTES = 8 * 1024;

function fail(code) {
  throw Object.assign(new Error(code), { code });
}

/** Pure one-envelope handler; dependencies are deliberately limited to clock and protocol/runtime. */
export function handleAssistantTextEnvelope(rawJson, { now = () => Date.now() } = {}) {
  const envelope = parseAssistantBridgeV2Envelope(rawJson);
  const runtime = createQXTextAssistantRuntime();

  if (envelope.operation === "prepare") {
    const prepared = runtime.prepare(envelope.payload);
    const createdAtEpochMs = now();
    if (!Number.isSafeInteger(createdAtEpochMs) || createdAtEpochMs < 1) fail("QX_TEXT_HOST_CLOCK_INVALID");
    const proposal = {
      ...prepared,
      createdAtEpochMs,
      expiresAtEpochMs: createdAtEpochMs + QX_ASSISTANT_BRIDGE_V2_MAX_PENDING_MS
    };
    proposal.proposalDigest = digestAssistantBridgeV2Proposal(envelope.requestId, proposal);
    const response = {
      protocol: envelope.protocol,
      requestId: envelope.requestId,
      operation: "provider_request",
      payload: proposal
    };
    validateAssistantBridgeV2Envelope(response, { nowEpochMs: createdAtEpochMs });
    return response;
  }

  if (envelope.operation === "resume") {
    const validated = runtime.validateResponse({
      text: envelope.payload.text,
      maxResponseBytes: MAX_CONVERSATION_RESPONSE_BYTES
    });
    return {
      protocol: envelope.protocol,
      requestId: envelope.requestId,
      operation: "resume",
      result: { role: validated.role, content: validated.content }
    };
  }

  fail("QX_TEXT_HOST_OPERATION_UNSUPPORTED");
}

export async function readBoundedStdin(stream = process.stdin) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > MAX_INPUT_BYTES) fail("QX_TEXT_HOST_INPUT_TOO_LARGE");
    chunks.push(bytes);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  } catch {
    fail("QX_TEXT_HOST_UTF8_INVALID");
  }
}

async function main() {
  try {
    const input = await readBoundedStdin();
    const result = handleAssistantTextEnvelope(input);
    const output = JSON.stringify(result);
    if (Buffer.byteLength(output, "utf8") > MAX_OUTPUT_BYTES) fail("QX_TEXT_HOST_OUTPUT_TOO_LARGE");
    process.stdout.write(output + "\n");
  } catch (error) {
    const code = typeof error?.code === "string" && /^[A-Z0-9_]{1,80}$/.test(error.code)
      ? error.code : "QX_TEXT_HOST_REQUEST_INVALID";
    process.stdout.write(JSON.stringify({ error: { code } }) + "\n");
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
