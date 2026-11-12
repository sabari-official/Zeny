# Ollama and Model Setup

## 1. Install Ollama

Install Ollama from its official distribution and verify:

```powershell
ollama --version
ollama list
```

The local service may already be running after installation. Do not download models automatically from the application.

## 2. Choose models deliberately

Select:
- one chat/instruction model compatible with the machine's RAM/VRAM and required context length;
- one embedding model supported by the application's embedding adapter.

Before downloading, check current model size, license, context length, structured-output/tool support, and hardware requirements. These details change; do not rely on stale model recommendations.

## 3. Pull models manually

After choosing a model, run the exact current model identifier, for example:

```powershell
ollama pull <CHAT_MODEL_ID>
ollama pull <EMBEDDING_MODEL_ID>
ollama list
```

Replace placeholders with model IDs you have reviewed. Do not run placeholder commands literally.

## 4. App configuration

Configure the local Ollama base URL using the current local API endpoint documented by Ollama. Keep the setting local and validate it from the backend.

The app must:
- show whether the service is reachable,
- show installed models,
- let the user select a model,
- never download a model automatically,
- never trigger email processing when a model is installed or selected,
- never silently use a cloud provider if local inference fails.

## 5. Embedding changes

Embedding model and vector dimensions are schema/data compatibility decisions. Changing the embedding model requires a planned explicit reindex operation. Do not change model dimensions in the database without a migration plan.
