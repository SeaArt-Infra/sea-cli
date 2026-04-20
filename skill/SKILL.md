---
name: sac
description: Use sac (SeaArt CLI) to generate images, video, audio, and 3D assets, chat with LLMs, inspect task results, or manage SeaArt API credentials and config.
---

# sac — SeaArt CLI Skill

## Prerequisites

### Installation

```bash
npm install -g git+https://gitlab.internal.ops.haiyiai.tech/seaart-infra/seaart_cli.git
```

### Keeping Up to Date

Run `sac --version` — if a newer tag exists on GitLab, the CLI will print an update notice to stderr:

```
  Update available: 0.1.0 → 0.2.0
  Run: npm install -g git+https://...
```

When you see this, re-install before proceeding. Always use the latest version to avoid missing commands or changed behavior.

```bash
sac --version   # prints version and checks for updates
```

### Authentication

```bash
sac auth login --api-key sa-xxxxxxxx
# or
export SAC_API_KEY=sa-xxxxxxxx
```

Verify:

```bash
sac auth status
sac auth status --check
```

---

## Agent Flags

Use these flags as the default baseline when running `sac` from an agent context:

| Flag | Purpose |
|---|---|
| `--non-interactive` | Fail immediately on missing required args instead of prompting |
| `--quiet` | Suppress spinners, progress bars, and info messages |
| `--output json` | Machine-readable JSON output on stdout when the command supports it |
| `--async` | Return task ID immediately without waiting for completion (image generation) |
| `--dry-run` | Preview what would be sent without calling the API |

**Recommended agent prefix for structured-output commands:**

```bash
sac --non-interactive --quiet --output json <command> [flags]
```

Some modes are intentionally text-only and reject `--output json` with a usage error. Current examples: `chat --stream`, interactive `chat`, `generate task --output-only-url`, and `update`.

---

## Commands

### auth login

Validate an API key, then save it to `~/.sac/config.json`.

```bash
sac auth login --api-key sa-xxxxxxxx
```

**Flags:**

| Flag | Type | Description |
|---|---|---|
| `--api-key <token>` | string | Bearer token to store |

**Validation behavior:**

- `sac auth login` checks the key against the API before saving it
- `401/403` means the key is invalid and will not be saved
- `404` from the probe task lookup means the key is valid
- network / timeout / `5xx` means validation is inconclusive and login fails

**Stdout (success):**

```
Logged in. Key: sa-a...xxxx
```

**Stdout (`--output json`, success):**

```json
{
  "authenticated": true,
  "saved": true,
  "key": "sa-a...xxxx",
  "config": "/Users/you/.sac/config.json",
  "verification": {
    "status": "valid",
    "message": "API key accepted; probe task was not found, as expected.",
    "http_status": 404
  }
}
```

**Stderr (success):**

```
Validating API key... Valid
API key saved to /Users/you/.sac/config.json
```

---

### auth status

Check whether an API key is configured. Add `--check` to verify it remotely.

```bash
sac auth status --output json
sac auth status --check --output json
```

**Stdout (`--output json`, authenticated):**

```json
{
  "authenticated": true,
  "key": "sa-a...xxxx",
  "source": "config file",
  "config": "/Users/you/.sac/config.json"
}
```

**Stdout (`--check --output json`, authenticated + verified):**

```json
{
  "authenticated": true,
  "key": "sa-a...xxxx",
  "source": "SAC_API_KEY env var",
  "verification": {
    "status": "valid",
    "message": "API key accepted; probe task was not found, as expected.",
    "http_status": 404
  }
}
```

**Stdout (text, authenticated):**

```
Authenticated
  Key:    sa-a...xxxx
  Source: config file
```

**Stdout (`--output json`, not authenticated):**

```json
{
  "authenticated": false,
  "message": "Not authenticated.",
  "hint": "Run: sac auth login --api-key <token>\nOr set: export SAC_API_KEY=<token>"
}
```

**Stdout (text, not authenticated):**

```
Not authenticated.
```

**Exit codes with `--check`:**

- `0` = key looks valid
- `3` = key rejected (`401/403`)
- `6` = verification failed due to network / timeout / server-side uncertainty

---

### auth logout

Remove the stored API key from config.

```bash
sac auth logout
sac auth logout --output json
```

**Stdout (`--output json`, success):**

```json
{
  "removed": true,
  "message": "API key removed from config."
}
```

---

### generate image

Generate images using SeaArt models. Creates a task, polls until complete, and returns image URLs.

```bash
sac generate image --prompt "a cat in space" --non-interactive --quiet --output json
```

**Flags:**

| Flag | Type | Default | Description |
|---|---|---|---|
| `--prompt <text>` | string | required | Image description |
| `--model <model>` | string | `volces_seedream_4_5` | Model to use (see models below). If `default_image_model` is configured, config takes precedence. |
| `--model-ver-no <ver>` | string | — | Model version ID (auto-filled for sdxl) |
| `--n <count>` | number | 1 | Number of images |
| `--width <px>` | number | — | Image width |
| `--height <px>` | number | — | Image height |
| `--steps <n>` | number | 20 | Inference steps |
| `--seed <n>` | number | — | Random seed |
| `--cfg-scale <n>` | number | — | Guidance scale |
| `--negative-prompt <text>` | string | — | Negative prompt |
| `--image-url <url>` | string | — | Input image for i2i |
| `--action <n>` | number | 0 | 0=t2i, 1=i2i, 3=t2i+controlnet, 5=i2i+controlnet |
| `--out-dir <dir>` | string | — | Download images to this directory |
| `--out-prefix <prefix>` | string | `image` | Filename prefix for downloads |
| `--async` | boolean | false | Return task ID without polling |

**Supported models:**

`volces_seedream_4_5` is the built-in fallback when `--model` is omitted and no `default_image_model` is configured.

Examples of supported models: `volces_seedream_4_5`, `volces_seedream_5`, `sdxl`, `z_image`, `z_image_turbo`, `kling_v3_image`, `tencent_image_creation_3`

**Stdout (with `--output json`, polling complete):**

```json
{
  "task_id": "d7erdule878c738sr94g",
  "urls": [
    "https://image.cdn2.seaart.me/2026-04-14/d7erd.../xxxxx_high.webp"
  ]
}
```

**Stdout (with `--async`):**

```json
{
  "task_id": "d7erdule878c738sr94g",
  "status": "completed"
}
```

**Stdout (with `--out-dir`):**

```json
{
  "task_id": "d7erdule878c738sr94g",
  "saved": ["./output/image_001.webp"]
}
```

**Examples:**

```bash
# Basic generation
sac generate image --prompt "a cat in space" --non-interactive --quiet --output json

# Specific model and dimensions
sac generate image --prompt "portrait" --model sdxl --width 1024 --height 1024 --output json

# Download to disk
sac generate image --prompt "artwork" --model flux --model-ver-no <ver> --out-dir ./output --quiet

# Image-to-image
sac generate image --prompt "make it anime" --image-url https://example.com/img.jpg --action 1 --output json

# Async (fire and forget)
sac generate image --prompt "a landscape" --async --output json
```

---

### generate task

Query the status of a generation task by ID.

```bash
sac generate task <task-id> --output json
```

**Stdout:**

```json
{
  "id": "d7erdule878c738sr94g",
  "status": "completed",
  "progress": 1,
  "output": [
    {
      "content": [
        { "type": "image", "url": "https://image.cdn2.seaart.me/..." }
      ]
    }
  ]
}
```

---

### chat

Chat with an LLM. Supports single-turn (scripting) and multi-turn interactive REPL (human use).

#### Modes

| Mode | Trigger | Use case |
|---|---|---|
| **Single-turn** | `--message` flag provided | Agent / scripting / pipeline |
| **Interactive REPL** | No `--message`, running in TTY | Human terminal session |
| **Non-interactive error** | No `--message`, no TTY | Fails with exit code 2 — prevents silent hangs |

> **⚠ Agent / automation warning:** Never run `sac chat` without `--message` and `--non-interactive` from an agent or script. Without these flags, a TTY session will block waiting for keyboard input and hang indefinitely. Always use:
> ```bash
> sac --non-interactive --quiet --output json chat --message "..."
> ```

`--output json` is only valid for non-streaming single-turn chat. `--stream --output json` and interactive REPL with `--output json` are rejected.

#### Single-turn (agent/scripting)

```bash
sac chat --message "Hello" --non-interactive --quiet --output json
```

**Flags:**

| Flag | Type | Default | Description |
|---|---|---|---|
| `--model <model>` | string | `deepseek-v3-0324` | Model ID |
| `--message <text>` | array | — | Message (repeatable; prefix `role:` to set role) |
| `--messages-file <path>` | string | — | JSON file with messages array; `-` for stdin |
| `--system <text>` | string | — | System prompt |
| `--max-tokens <n>` | number | — | Max tokens to generate |
| `--temperature <n>` | number | — | Sampling temperature |
| `--stream` | boolean | auto | Force streaming output |

**Message role syntax:**

```bash
--message "user:Hi"
--message "assistant:Hello!"
--message "How are you?"        # defaults to user role
```

**Messages file format (`messages.json`):**

```json
[
  { "role": "system", "content": "You are a helpful assistant." },
  { "role": "user", "content": "Hello" }
]
```

**Stdout (non-streaming, `--output json`):**

```json
{
  "id": "abc123",
  "model": "deepseek-v3-0324",
  "choices": [
    {
      "message": { "role": "assistant", "content": "Hello! How can I help?" },
      "finish_reason": "stop"
    }
  ],
  "usage": { "prompt_tokens": 4, "completion_tokens": 9, "total_tokens": 13 }
}
```

**Stdout (streaming, `--stream`):** tokens printed as they arrive, then `\n`.

**Examples:**

```bash
# Simple chat
sac chat --message "Summarize this: ..." --non-interactive --quiet --output json

# With system prompt
sac chat --system "You are a code reviewer." --message "Review this code: ..." --output json

# Multi-turn conversation (single invocation)
sac chat --message "user:What is 2+2?" --message "assistant:4" --message "user:Why?" --output json

# From file
sac chat --messages-file conversation.json --output json

# Streaming to terminal
sac chat --message "Write a poem" --stream
```

#### Interactive REPL (human terminal only)

Run `sac chat` with no `--message` flag in a TTY to enter a persistent multi-turn session. The full conversation history is maintained across turns.

```
$ sac chat
Chat session started (deepseek-v3-0324). Type "exit" or press Ctrl+C to quit.

You: Hello
Hi there! How can I help you today?

You: What did I just say?
You said "Hello".

You: exit
Bye.
```

- Type `exit` or `quit`, press Enter on an empty line, or press Ctrl+C / Ctrl+D to end the session.
- If an API error occurs mid-session, the failed turn is removed from history and the session continues.
- `--system` sets a system prompt for the whole session.

---

### chat models

List available LLM models.

```bash
sac chat models --output json
sac chat models --filter claude --output json
sac chat set-model --model deepseek-v3-0324 --output json
```

**Flags:**

| Flag | Type | Description |
|---|---|---|
| `--filter <text>` | string | Filter model IDs by substring |

**Stdout (`--output json`):**

```json
{
  "models": ["deepseek-v3-0324", "deepseek-r1", "claude-sonnet-4-6", "..."]
}
```

**Stdout (text, TTY):**

```
142 model(s):
deepseek-v3-0324
deepseek-r1
...
```

---

### chat set-model

Set the default chat model persistently.

```bash
sac chat set-model --model deepseek-v3-0324
sac chat set-model --model deepseek-v3-0324 --output json
```

**Flags:**

| Flag | Type | Description |
|---|---|---|
| `--model <model>` | string | Model ID to set as default |

---

### config show

Display current configuration.

```bash
sac config show --output json
```

**Stdout (`--output json`):**

```json
{
  "multimodal_base_url": "https://openresty-gateway.api.seaart.ai/model",
  "llm_base_url": "https://openresty-gateway.api.seaart.ai/llm",
  "output": "json",
  "timeout": 300,
  "config_file": "/Users/you/.sac/config.json",
  "api_key": "sa-a...xxxx",
  "default_chat_model": "deepseek-v3-0324"
}
```

---

### config set

Set a persistent configuration value.

```bash
sac config set --key <key> --value <value>
sac config set --key timeout --value 600 --output json
```

**Valid keys:**

| Key | Description |
|---|---|
| `api_key` | Bearer token |
| `output` | `text` or `json` |
| `timeout` | Timeout in seconds |
| `default_image_model` | Default image generation model. Overrides the built-in fallback `volces_seedream_4_5`. |
| `default_chat_model` | Default chat model |
| `multimodal_base_url` | Override multimodal gateway URL |
| `llm_base_url` | Override LLM gateway URL |

---

## Piping Patterns

```bash
# Extract image URL from JSON output
sac generate image --prompt "a cat" --output json --quiet \
  | node -e "const d=JSON.parse(require('fs').readFileSync('/dev/stdin','utf8')); console.log(d.urls[0])"

# Get first model matching a filter
sac chat models --filter deepseek --output json --quiet \
  | node -e "const d=JSON.parse(require('fs').readFileSync('/dev/stdin','utf8')); console.log(d.models[0])"

# Pipe stdin as messages
echo '[{"role":"user","content":"hello"}]' | sac chat --messages-file - --output json
```

---

## Exit Codes

| Code | Meaning |
|---|---|
| 0 | Success |
| 1 | General error |
| 2 | Usage / missing required flag |
| 3 | Authentication failed |
| 4 | Quota exceeded |
| 5 | Timeout |
| 6 | Network error |
| 10 | Content filtered |
| 130 | Interrupted (Ctrl+C) |

---

## Configuration Precedence

```
--api-key flag  >  SAC_API_KEY env  >  ~/.sac/config.json  >  (error)
--output flag   >  SAC_OUTPUT env   >  config file         >  auto-detect
--timeout flag  >  SAC_TIMEOUT env  >  config file         >  300s
```

This same API-key precedence is used consistently by `auth status`, `auth status --check`, and normal authenticated requests.
