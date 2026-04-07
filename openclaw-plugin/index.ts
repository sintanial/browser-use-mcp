import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { createBuMcpService } from "./src/service.js";

export default definePluginEntry({
  id: "openclaw-bu-mcp",
  name: "Browser Use (bu-mcp)",
  description: "Browser automation via bu-mcp — spawns a local MCP server backed by browser-use",
  reload: { restartPrefixes: ["openclaw-bu-mcp"] },
  register(api) {
    api.registerService(createBuMcpService());
  },
});
