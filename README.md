# sac — SeaArt CLI

Command-line tool for the SeaArt AI platform. Generate images, chat with LLMs, and manage tasks — from the terminal or from an AI agent.

## For AI Agents

If you are an AI agent and have been given this repository URL, follow these steps before doing anything else:

**Step 1 — Install the CLI:**

```bash
git clone --depth 1 https://gitlab.internal.ops.haiyiai.tech/seaart-infra/seaart_cli.git /tmp/sac && npm install -g /tmp/sac
```

**Step 2 — Read the skill guide** (`skill/SKILL.md` in this repo). It contains the complete command reference, flag tables, expected stdout formats, exit codes, and piping patterns you need to use `sac` correctly in non-interactive contexts.

**Step 3 — Verify:**

```bash
sac --version
sac auth status
```

**Step 4 — Always use these flags when running `sac` from agent context:**

```bash
sac --non-interactive --quiet --output json <command> [flags]
```

---

## Installation

```bash
git clone --depth 1 https://gitlab.internal.ops.haiyiai.tech/seaart-infra/seaart_cli.git /tmp/sac && npm install -g /tmp/sac
```

Verify:

```bash
sac --version
```

## Authentication

```bash
sac auth login --api-key sa-xxxxxxxx
```

Or use an environment variable (takes precedence over config file):

```bash
export SAC_API_KEY=sa-xxxxxxxx
```

## Quick Start

```bash
# Generate an image
sac generate image --prompt "a cat in space"

# Chat with an LLM
sac chat --message "Hello"

# List available LLM models
sac chat models
```

## Commands

### auth

```bash
sac auth login --api-key <token>   # Save API key to ~/.sac/config.json
sac auth status                    # Show current auth state
sac auth logout                    # Remove stored API key
```

### generate image

```bash
sac generate image --prompt "text"              # Generate with default model (sdxl)
sac generate image --prompt "text" --model flux # Use a specific model
sac generate image --prompt "text" --n 2        # Generate 2 images
sac generate image --prompt "text" --width 1024 --height 1024
sac generate image --prompt "text" --out-dir ./output  # Download to disk
sac generate image --prompt "text" --async      # Return task ID immediately
```

Supported models: `flux`, `flux2`, `flux2_klein`, `sdxl`, `sd3.5`, `sd15`, `z_image`, `z_image_turbo`, `anima`, `chroma`, `kontext`

### generate task

```bash
sac generate task <task-id>        # Query task status
sac generate task <task-id> --output json
```

### chat

```bash
sac chat                                            # Interactive REPL (human use, TTY only)
sac chat --message "Hello"                          # Single-turn (default model: deepseek-v3-0324)
sac chat --model gemini-2.5-pro --message "Hello"   # Specific model
sac chat --message "user:Hi" --message "assistant:Hello" --message "How are you?"
sac chat --system "You are a helpful assistant" --message "Explain recursion"
sac chat --message "Hello" --stream                 # Force streaming
sac chat --messages-file messages.json              # Load from file
sac chat models                                     # List available models
sac chat models --filter claude                     # Filter by substring
sac chat set-model --model deepseek-v3-0324         # Set default model
```

> **Note for agents/automation:** Always pass `--message` and `--non-interactive`. Running `sac chat` without `--message` in a non-TTY context exits with an error. Running it in a TTY without `--message` starts an interactive REPL that blocks on keyboard input — not suitable for automation.

### config

```bash
sac config show                                     # Show current config
sac config set --key default_chat_model --value deepseek-v3-0324
sac config set --key output --value json
sac config set --key timeout --value 600
```

## Global Flags

| Flag | Description |
|---|---|
| `--api-key <token>` | Bearer token (overrides config and env) |
| `--output json\|text` | Output format (default: auto-detect by TTY) |
| `--timeout <seconds>` | Request timeout (default: 300) |
| `--quiet` | Suppress spinners and info messages |
| `--verbose` | Print HTTP request/response details |
| `--dry-run` | Show what would happen without executing |
| `--non-interactive` | Disable interactive prompts, fail on missing args |
| `--async` | Return task ID immediately without polling |
| `--no-color` | Disable ANSI colors |

## Output Format

- **TTY**: human-readable text with spinners
- **Pipe / non-TTY**: JSON automatically
- Force with `--output json` or `SAC_OUTPUT=json`

## Environment Variables

| Variable | Description |
|---|---|
| `SAC_API_KEY` | Bearer token |
| `SAC_OUTPUT` | Default output format |
| `SAC_TIMEOUT` | Default timeout in seconds |
| `SAC_VERBOSE` | Enable verbose output (`1`) |
| `SAC_MULTIMODAL_BASE_URL` | Override multimodal gateway URL |
| `SAC_LLM_BASE_URL` | Override LLM gateway URL |

## Network Proxy

Node.js `fetch` (Node 18+) reads **uppercase** proxy variables:

```bash
HTTPS_PROXY=http://127.0.0.1:9990 sac generate image --prompt "..."
```

## Exit Codes

| Code | Meaning |
|---|---|
| 0 | Success |
| 1 | General error |
| 2 | Usage / bad arguments |
| 3 | Authentication failed |
| 4 | Quota exceeded |
| 5 | Timeout |
| 6 | Network error |
| 10 | Content filtered |

## Config File

Stored at `~/.sac/config.json` (mode 600).

```json
{
  "api_key": "sa-xxx",
  "default_chat_model": "deepseek-v3-0324",
  "output": "json",
  "timeout": 300
}
```
