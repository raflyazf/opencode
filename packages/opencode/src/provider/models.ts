import { Global } from "../global"
import { Log } from "../util/log"
import path from "path"
import z from "zod"
import { Installation } from "../installation"
import { Flag } from "../flag/flag"
import { lazy } from "@/util/lazy"

// Try to import bundled snapshot (generated at build time)
// Falls back to undefined in dev mode when snapshot doesn't exist
/* @ts-ignore */

export namespace ModelsDev {
  const log = Log.create({ service: "models.dev" })
  const filepath = path.join(Global.Path.cache, "models.json")

  export const Model = z.object({
    id: z.string(),
    name: z.string(),
    family: z.string().optional(),
    release_date: z.string(),
    attachment: z.boolean(),
    reasoning: z.boolean(),
    temperature: z.boolean(),
    tool_call: z.boolean(),
    interleaved: z
      .union([
        z.literal(true),
        z
          .object({
            field: z.enum(["reasoning_content", "reasoning_details"]),
          })
          .strict(),
      ])
      .optional(),
    cost: z
      .object({
        input: z.number(),
        output: z.number(),
        cache_read: z.number().optional(),
        cache_write: z.number().optional(),
        context_over_200k: z
          .object({
            input: z.number(),
            output: z.number(),
            cache_read: z.number().optional(),
            cache_write: z.number().optional(),
          })
          .optional(),
      })
      .optional(),
    limit: z.object({
      context: z.number(),
      input: z.number().optional(),
      output: z.number(),
    }),
    modalities: z
      .object({
        input: z.array(z.enum(["text", "audio", "image", "video", "pdf"])),
        output: z.array(z.enum(["text", "audio", "image", "video", "pdf"])),
      })
      .optional(),
    experimental: z.boolean().optional(),
    status: z.enum(["alpha", "beta", "deprecated"]).optional(),
    options: z.record(z.string(), z.any()),
    headers: z.record(z.string(), z.string()).optional(),
    provider: z.object({ npm: z.string().optional(), api: z.string().optional() }).optional(),
    variants: z.record(z.string(), z.record(z.string(), z.any())).optional(),
  })
  export type Model = z.infer<typeof Model>

  export const Provider = z.object({
    api: z.string().optional(),
    name: z.string(),
    env: z.array(z.string()),
    id: z.string(),
    npm: z.string().optional(),
    models: z.record(z.string(), Model),
  })

  export type Provider = z.infer<typeof Provider>

  function url() {
    return Flag.OPENCODE_MODELS_URL || "https://models.dev"
  }

  function addGitlabGpt53Codex(data: Record<string, Provider>) {
    const gitlab = data.gitlab ?? {
      id: "gitlab",
      env: ["GITLAB_TOKEN"],
      npm: "@gitlab/gitlab-ai-provider",
      name: "GitLab Duo",
      models: {},
    }
    const models = gitlab.models ?? {}
    if (models["duo-chat-gpt-5-3-codex"]) {
      data.gitlab = { ...gitlab, models }
      return data
    }
    const base = models["duo-chat-gpt-5-2-codex"] ?? {
      id: "duo-chat-gpt-5-2-codex",
      name: "Agentic Chat (GPT-5.2 Codex)",
      family: "gpt-codex",
      attachment: true,
      reasoning: true,
      tool_call: true,
      structured_output: true,
      temperature: false,
      knowledge: "2025-08-31",
      release_date: "2026-01-22",
      last_updated: "2026-01-22",
      modalities: { input: ["text", "image", "pdf"], output: ["text"] },
      open_weights: false,
      cost: { input: 0, output: 0 },
      limit: { context: 400000, input: 272000, output: 128000 },
      options: {},
    }
    data.gitlab = {
      ...gitlab,
      models: {
        ...models,
        "duo-chat-gpt-5-3-codex": {
          ...base,
          id: "duo-chat-gpt-5-3-codex",
          name: "Agentic Chat (GPT-5.3 Codex)",
          release_date: "2026-02-11",
        },
      },
    }
    return data
  }

  function addGitlabOpus46(data: Record<string, Provider>) {
    const gitlab = data.gitlab ?? {
      id: "gitlab",
      env: ["GITLAB_TOKEN"],
      npm: "@gitlab/gitlab-ai-provider",
      name: "GitLab Duo",
      models: {},
    }
    const models = gitlab.models ?? {}
    const base = models["duo-chat-opus-4-6"] ??
      models["duo-chat-opus-4-5"] ?? {
        id: "duo-chat-opus-4-5",
        name: "Agentic Chat (Claude Opus 4.5)",
        family: "claude-opus",
        attachment: true,
        reasoning: true,
        tool_call: true,
        temperature: true,
        knowledge: "2025-03-31",
        release_date: "2026-01-08",
        last_updated: "2026-01-08",
        modalities: { input: ["text", "image", "pdf"], output: ["text"] },
        open_weights: false,
        cost: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
        limit: { context: 200000, output: 64000 },
        options: {},
      }
    data.gitlab = {
      ...gitlab,
      models: {
        ...models,
        "duo-chat-opus-4-6": {
          ...base,
          id: "duo-chat-opus-4-6",
          name: "Agentic Chat (Claude Opus 4.6)",
          release_date: "2026-02-05",
          limit: { context: 1000000, output: 128000 },
        },
      },
    }
    return data
  }

  export const Data = lazy(async () => {
    const file = Bun.file(Flag.OPENCODE_MODELS_PATH ?? filepath)
    const result = await file.json().catch(() => {})
    if (result) return addGitlabGpt53Codex(addGitlabOpus46(result as Record<string, Provider>))
    // @ts-ignore
    const snapshot = await import("./models-snapshot")
      .then((m) => m.snapshot as Record<string, unknown>)
      .catch(() => undefined)
    if (snapshot) return addGitlabGpt53Codex(addGitlabOpus46(snapshot as Record<string, Provider>))
    if (Flag.OPENCODE_DISABLE_MODELS_FETCH) return addGitlabGpt53Codex(addGitlabOpus46({}))
    const json = await fetch(`${url()}/api.json`).then((x) => x.text())
    return addGitlabGpt53Codex(addGitlabOpus46(JSON.parse(json) as Record<string, Provider>))
  })

  export async function get() {
    const result = await Data()
    return result as Record<string, Provider>
  }

  export async function refresh() {
    const file = Bun.file(filepath)
    const result = await fetch(`${url()}/api.json`, {
      headers: {
        "User-Agent": Installation.USER_AGENT,
      },
      signal: AbortSignal.timeout(10 * 1000),
    }).catch((e) => {
      log.error("Failed to fetch models.dev", {
        error: e,
      })
    })
    if (result && result.ok) {
      await Bun.write(file, await result.text())
      ModelsDev.Data.reset()
    }
  }
}

if (!Flag.OPENCODE_DISABLE_MODELS_FETCH && !process.argv.includes("--get-yargs-completions")) {
  ModelsDev.refresh()
  setInterval(
    async () => {
      await ModelsDev.refresh()
    },
    60 * 1000 * 60,
  ).unref()
}
