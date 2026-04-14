# CLI Design

## Command Grammar

```
sac <resource> [<subcommand>] [flags]
```

## Command Tree

```
sac
├── auth
│   ├── login        --api-key <token>
│   ├── status
│   └── logout
├── generate
│   ├── image        --prompt <text> [--model] [--n] [--width] [--height] [--steps] [--seed] [--cfg-scale] [--negative-prompt] [--image-url] [--action] [--out-dir] [--out-prefix] [--async]
│   └── task         <task-id>
├── chat             --message <text> [--model] [--system] [--messages-file] [--max-tokens] [--temperature] [--stream]
│   ├── models       [--filter]
│   └── set-model    --model <id>
└── config
    ├── show
    └── set          --key <key> --value <value>
```

## API Gateways

| Gateway | Base URL | Purpose |
|---|---|---|
| Multimodal | `https://openresty-gateway.api.seaart.ai/model` | Image generation |
| LLM | `https://openresty-gateway.api.seaart.ai/llm` | Chat completions, model listing |

Authentication: `Authorization: Bearer <token>` on both gateways.

## Multimodal Task Lifecycle

```
POST /model/v1/generation
  → { id, status }

GET /model/v1/generation/task/{id}   (poll every 3s)
  → { status: "in_progress"|"completed"|"failed", progress: 0-1 }

completed → output[].content[].url   (image URLs)
```

## Output Format Detection

```
--output json  →  JSON
--output text  →  text
(piped / !isTTY)  →  JSON  (automatic)
(TTY)             →  text  (automatic)
```

## Configuration Precedence

```
--api-key flag
  > SAC_API_KEY env var
  > ~/.sac/config.json api_key
  > (no auth — error)

--output flag
  > SAC_OUTPUT env var
  > config file output
  > auto-detect (TTY → text, pipe → json)

--timeout flag
  > SAC_TIMEOUT env var
  > config file timeout
  > 300 (seconds)
```

## Exit Codes

| Code | Meaning |
|---|---|
| 0 | Success |
| 1 | General |
| 2 | Usage / bad args |
| 3 | Auth failure |
| 4 | Quota exceeded |
| 5 | Timeout |
| 6 | Network error |
| 10 | Content filtered |
| 130 | Interrupted (Ctrl+C) |
