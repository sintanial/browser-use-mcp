import { spawn, type ChildProcess } from "node:child_process";
import type { OpenClawPluginService, OpenClawPluginServiceContext } from "openclaw/plugin-sdk/plugin-entry";

const DEFAULT_COMMAND = "bu-mcp";
const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_PORT = 8765;
const DEFAULT_MCP_PATH = "/mcp";
const HEALTH_CHECK_TIMEOUT_MS = 30_000;
const HEALTH_CHECK_INTERVAL_MS = 500;

type BuMcpConfig = {
  command?: string;
  host?: string;
  port?: number;
  mcpPath?: string;
  openaiApiKey?: string;
  anthropicApiKey?: string;
  browserUseApiKey?: string;
};

function readPluginConfig(ctx: OpenClawPluginServiceContext): BuMcpConfig {
  const plugins = (ctx.config as Record<string, unknown>)?.plugins as Record<string, unknown> | undefined;
  const entries = plugins?.entries as Record<string, unknown> | undefined;
  const entry = entries?.["openclaw-bu-mcp"] as Record<string, unknown> | undefined;
  return (entry?.config as BuMcpConfig) ?? {};
}

async function waitForReady(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(url, { method: "GET", signal: AbortSignal.timeout(2000) });
      if (resp.ok || resp.status === 405 || resp.status === 406) {
        return;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, HEALTH_CHECK_INTERVAL_MS));
  }
  throw new Error(`bu-mcp did not become ready within ${timeoutMs}ms (${url})`);
}

export function createBuMcpService(): OpenClawPluginService {
  let child: ChildProcess | null = null;

  return {
    id: "bu-mcp",

    start: async (ctx) => {
      if (child) return;

      const cfg = readPluginConfig(ctx);
      const command = cfg.command ?? DEFAULT_COMMAND;
      const host = cfg.host ?? DEFAULT_HOST;
      const port = cfg.port ?? DEFAULT_PORT;
      const mcpPath = cfg.mcpPath ?? DEFAULT_MCP_PATH;

      const env: Record<string, string> = {
        ...(process.env as Record<string, string>),
        BU_MCP_HOST: host,
        BU_MCP_PORT: String(port),
        BU_MCP_HTTP_PATH: mcpPath,
      };

      // API keys: plugin config overrides → fall back to container env (OPENAI_API_KEY already present).
      if (cfg.openaiApiKey) env.OPENAI_API_KEY = cfg.openaiApiKey;
      if (cfg.anthropicApiKey) env.ANTHROPIC_API_KEY = cfg.anthropicApiKey;
      if (cfg.browserUseApiKey) env.BROWSER_USE_API_KEY = cfg.browserUseApiKey;

      ctx.logger.info(`starting bu-mcp: ${command} on ${host}:${port}${mcpPath}`);

      child = spawn(command, [], {
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });

      child.stdout?.on("data", (data: Buffer) => {
        for (const line of data.toString().split("\n").filter(Boolean)) {
          ctx.logger.info(`[bu-mcp] ${line}`);
        }
      });
      child.stderr?.on("data", (data: Buffer) => {
        for (const line of data.toString().split("\n").filter(Boolean)) {
          ctx.logger.warn(`[bu-mcp] ${line}`);
        }
      });

      child.on("exit", (code) => {
        ctx.logger.info(`bu-mcp exited with code ${code}`);
        child = null;
      });

      const mcpUrl = `http://${host}:${port}${mcpPath}`;
      try {
        await waitForReady(mcpUrl, HEALTH_CHECK_TIMEOUT_MS);
        ctx.logger.info(`bu-mcp ready at ${mcpUrl}`);
      } catch (err) {
        ctx.logger.warn(`bu-mcp health check failed: ${err}`);
        child?.kill();
        child = null;
        throw err;
      }
    },

    stop: async (ctx) => {
      if (!child) return;
      ctx.logger.info("stopping bu-mcp");
      child.kill("SIGTERM");
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(() => {
          child?.kill("SIGKILL");
          resolve();
        }, 5000);
        child?.on("exit", () => {
          clearTimeout(timeout);
          resolve();
        });
      });
      child = null;
    },
  };
}
