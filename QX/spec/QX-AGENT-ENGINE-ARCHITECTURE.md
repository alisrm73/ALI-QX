# QX Agent Engine — Architecture Foundation

**Status:** Design baseline for review; documentation only.  
**Branch:** `feat/qx-agent-engine-foundation`  
**Base:** `main`  
**Scope:** Coordinate existing QX Core capabilities into a safe, auditable agent workflow. This document does not claim that the orchestrator is implemented.

## 1. Product decision

ALI-QX keeps QX as its native language and QX Core as its compiler/runtime foundation. QX Agent Engine is an orchestration layer above the existing engine; it is not a replacement language, a second runtime, or a provider-specific chatbot.

The user may describe an outcome in Arabic or another supported natural language. The agent turns that intent into a reviewable plan, uses QX-native project artifacts where the current language/runtime supports them, delegates approved work to existing QX Core services, and reports evidence and limitations.

## 2. Existing foundations verified in the repository

The following are existing components, not proposed replacements:

- **Idea Analyzer** (`engine/qx-core/src/idea-analyzer.js`): accepts a trusted host-provided analyzer; the module itself does not access provider credentials or the network.
- **Project workflow and project model:** existing QX Core project drafting, approval, build, diagnostics, testing, and delivery modules.
- **Integration Broker** (`engine/qx-core/src/integration-broker.js`): host-owned connector registry; each operation declares permissions; grants are explicit; requests are bounded and fail closed. Connector objects, credentials, URLs, and host capabilities are not exposed to QX source.
- **MCP server** (`integrations/mcp-server/src/index.js`): exposes project draft, approval, environment/project inspection, diagnosis, repair proposal, smart test, and guarded repair execution tools.
- **QX language pipeline:** geometric token registry, Lexer, Parser, geometric AST adapter, semantic analysis, QIR, VM and supported backends.
- **AI provider integration:** provider-neutral host integration exists on the Phase 8 development branch; it must remain optional and must not become a mandatory vendor dependency.

These components provide useful primitives, but they do not yet constitute a complete autonomous agent loop.

## 3. Missing orchestration layer

The missing product layer is a coordinator that owns a task from request to verified result. It must connect:

1. Intent and clarification.
2. Capability discovery from the tools actually registered by the host.
3. Planning with explicit preconditions, dependencies, expected outputs, and risk.
4. QX source/artifact generation when the task is representable by approved QX contracts.
5. Static parsing, semantic validation, QIR validation, and policy checks.
6. Human approval for consequential or externally visible actions.
7. Bounded execution through QX Core, MCP tools, or registered connectors.
8. Observation of actual outputs, test results, diagnostics, and failures.
9. Repair proposal and re-test, within an explicit retry budget.
10. Final report with evidence, changed files, test status, and remaining work.

The agent must not invent a capability because a symbol name or tool label exists. It may call only a capability registered and exposed by the trusted host.

## 4. Request lifecycle

```text
Natural-language request
        |
        v
Intent + constraints
        |
        v
Capability catalog (registered tools/connectors only)
        |
        v
Plan + risk classification
        |
        v
QX source/artifact draft (when applicable)
        |
        v
Lexer -> Parser/AST -> Semantic validation -> QIR validation
        |
        v
Approval gate (when required)
        |
        v
QX Core / MCP / approved connector execution
        |
        v
Observe outputs -> tests -> diagnostics
        |
        +---- bounded repair proposal/re-test loop
        |
        v
Evidence-backed completion report
```

This is the target architecture, not a claim that this complete flow currently runs end to end.

## 5. QX language is the native implementation language

- The agent must preserve the approved QX geometric vocabulary and Grammar V1.
- When creating a QX project, it should produce QX source and QX project artifacts, not silently substitute JavaScript, Python, or another language as the user's project language.
- Host-side implementation code may use the repository's existing implementation languages where required by QX Core; that does not change the language emitted for a QX project.
- A QX glyph can be emitted only in a context allowed by its current symbol contract.
- If the requested behavior has no implemented QX contract or backend, the agent must say so and either propose a separate host capability or mark the item as blocked. It must not fake support by generating a decorative symbol sequence.

See [QX Geometric Language — Agent Integration](QX-GEOMETRIC-LANGUAGE-AGENT-INTEGRATION.md).

## 6. Tool and connector boundary

The agent may use three distinct execution surfaces:

### 6.1 QX Core operations

Use QX Core project workflows, semantic analysis, QIR, VM, build, diagnostics, repair, and test APIs. QX source remains untrusted input until validated.

### 6.2 MCP tools

MCP is a transport and tool-discovery boundary, not a permission bypass. The agent may invoke only tools exposed in the active MCP tool catalog. Project repair execution remains blocked unless a trusted approval host approves the exact proposed changes.

### 6.3 External applications and services

External access is through a trusted host-registered Integration Broker connector or another explicitly approved adapter. Each connector operation must declare:
- stable connector and operation identifiers;
- versioned contract and bounded input/output schema;
- required permissions/scopes;
- timeout, concurrency, and payload limits;
- credential and destination handling inside the trusted adapter;
- audit information and cancellation behavior.

No generic automatic login, credential scraping, arbitrary URL fetch, or unrestricted device control is implied. Android/UI automation, where later justified, requires its own narrowly scoped host adapter and approval model.

## 7. Safety, approvals, and audit

Default-deny is mandatory.

- Planning and drafting are separate from execution.
- Read-only inspection may run only through explicitly available read permissions.
- Writes, deletion, publishing, purchases, account changes, external messages, deployment, and other consequential actions require an approval policy appropriate to the action.
- Repair approval must bind to the exact proposed diff/operation, not a vague task-level consent.
- Secrets stay in trusted host storage and never enter QX source, generated assets, logs, or model-visible tool output.
- Every run records task ID, plan revision, tool/connector version, permission decision, approval reference, input/output digest where appropriate, test evidence, and final status.
- Limits apply to time, tool rounds, recursion, retries, output size, and concurrent operations.
- Failure to resolve a permission, contract, or policy decision means deny and report; never silently widen permissions.

## 8. Provider neutrality

The orchestrator consumes a provider interface supplied by the host. It must not hard-code a paid provider, require a provider account to use deterministic QX Core features, or embed API keys in the repository. Provider adapters are optional and replaceable. Offline or deterministic workflows should remain available wherever the underlying QX Core operation does not require a model.

## 9. Non-goals of this foundation

This document does not implement autonomous app discovery, universal API compatibility, arbitrary Android control, unrestricted shell execution, automatic deployment, or a fully autonomous self-modifying agent. Those require separate capability contracts, security review, implementation, and tests.

## 10. Acceptance criteria for the architecture

- The orchestrator is a separate layer and reuses QX Core rather than duplicating compiler/runtime behavior.
- All actions are selected from a host-provided capability catalog.
- Plans distinguish draft, approval-required, running, verified, failed, and blocked states.
- QX source passes the real Lexer, Parser, Semantic Analyzer, and QIR validator before execution.
- Unsupported symbols or backends are reported as unsupported, not simulated.
- Connector operations are registered, permissioned, bounded, and auditable.
- Consequential actions fail closed without exact trusted approval.
- A completion claim includes actual test/output evidence.
- No provider is mandatory for deterministic core workflows.

**Implementation status:** Not implemented by this document. The next step is a reviewed, testable vertical slice described in [the implementation plan](QX-AGENT-ENGINE-IMPLEMENTATION-PLAN.md).
