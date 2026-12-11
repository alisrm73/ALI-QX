# QX Studio AI Assistant

The Android app includes an AI chat page backed by a configurable OpenAI Chat Completions-compatible endpoint.

## What is active in the app code

- A real chat request is sent to the configured endpoint.
- Tool calling is enabled for `qx_web_search`.
- Current-information questions instruct the model to search before answering.
- Search calls use the existing free, anonymous Mwmbl v2 service already used by the Search page.
- Returned source titles and URLs are shown below the assistant answer and open in QX Studio's web reader.
- Endpoint, model, and API key are stored in Flutter secure storage, not project files.
- Remote endpoints require HTTPS. Plain HTTP is allowed only for loopback addresses, for local model servers.
- The user chooses the endpoint and model; no vendor or model is selected by default.

## Configure

Open **مساعد AI / AI Assistant** from the QX Studio home screen and enter:

- Base URL, for example `https://your-provider.example/v1`
- Chat Completions path, usually `/chat/completions`
- Exact model identifier expected by that endpoint
- API key, if required by the endpoint

Use **اختبار الاتصال / Test connection** before chatting. The test makes the model call the live web-search tool, performs a real Mwmbl search, and verifies the model can continue with the returned source. A success therefore checks both AI API access and internet search from the phone.

A local OpenAI-compatible model server can use a loopback URL such as `http://127.0.0.1:11434/v1`, if such a server is already installed and listening on the Android device. This does not install Ollama or imply official Ollama Android support.

## Compatibility boundary

This app currently implements the OpenAI Chat Completions request/response format with function/tool calling. Many gateways and local model servers support it. An API using a different native protocol (for example a provider-specific Messages or GenerateContent format) needs a dedicated adapter before it can be selected here. The server-side adapter registry is designed to accept those adapters, but does not magically translate every API.

## Live verification boundary

Automated tests use a mocked API response and mocked search results. They verify the tool-call round trip and source handling, but they do not prove a live AI provider connection. A real connection test requires a reachable endpoint, a model identifier, and credentials when the provider requires them. No ChatGPT account/session is reused as an API key, and no direct ChatGPT connection is claimed.
