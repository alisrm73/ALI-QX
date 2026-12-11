# ALI-QX Mobile Integration Host

This directory is a **separate ALI-QX integration target derived from the shared QX Studio application baseline**. It is not the canonical `QX-Project` repository, and its presence does not mean that QX Studio was moved into ALI-QX.

## Repository boundaries

- Canonical standalone QX Studio application: [alisrm73/QX-Project](https://github.com/alisrm73/QX-Project).
- ALI-QX-specific mobile integration target: this directory, `applications/qx-studio/`.
- The two targets share application history and a common UI baseline, but their dependencies and runtime responsibilities have diverged. The ALI-QX target includes the embedded QX Core mobile runtime assets, QuickJS integration, Termux/MCP bridge, Android native host, and dedicated workflows/tests.
- Changes are not synchronized automatically. Do not copy or replace files wholesale between repositories; review and port only intentional, compatible changes.
- Product-level integration with the canonical application remains governed by the API/protocol boundary in `QX/spec/ALI-QX-MASTER-INTEGRATED-PLAN.md`.

## Purpose

This target validates and hosts ALI-QX mobile integration capabilities. It does not replace the canonical QX Studio application and does not prove that the ALI-QX Android Backend can generate arbitrary user Android projects.

See the master integrated plan for scope, security boundaries, and evidence requirements.
