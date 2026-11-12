# Windows Prerequisites

## Required development tools

1. **Git for Windows** — source control.
2. **Node.js LTS + npm** — frontend tooling. Use the version declared by the project once pinned.
3. **Python** — backend runtime and packaging. Use the project's supported version after dependency compatibility is tested.
4. **Rust toolchain** — required by Tauri.
5. **Microsoft C++ Build Tools / Windows SDK** — required by the selected Tauri Windows build setup.
6. **PostgreSQL** — local primary database.
7. **pgvector** — PostgreSQL extension for vector similarity search.
8. **Ollama** — optional local model runtime.
9. **Google Cloud account/project** — needed to configure Gmail API OAuth.

Use the current official installation instructions for each tool. Do not assume an old version is compatible simply because it installs.

## Verify installations

Open a new PowerShell window after installation and check:

```powershell
git --version
node --version
npm --version
python --version
py --version
rustc --version
cargo --version
psql --version
ollama --version
```

A command may not exist if its optional component is not installed. Record actual versions in `docs/environment-matrix.md` and pin a supported combination before release.

## Tauri prerequisites

Follow the official Tauri v2 Windows prerequisites and setup instructions. Confirm WebView2 Runtime availability. Do not disable Windows security features to make a build work.
