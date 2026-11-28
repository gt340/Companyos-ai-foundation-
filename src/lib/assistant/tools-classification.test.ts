import { describe, expect, it } from "vitest";
import { ASSISTANT_TOOLS, MUTATING_TOOL_NAMES, READ_ONLY_TOOL_NAMES } from "./tools";

describe("assistant tool mutation classification", () => {
  it("routes persistent agent-memory writes through the confirmation flow", () => {
    const tool = ASSISTANT_TOOLS.find((item) => item.name === "send_agent_message");

    expect(tool).toBeDefined();
    expect(tool?.mutating).toBe(true);
    expect(MUTATING_TOOL_NAMES).toContain("send_agent_message");
    expect(READ_ONLY_TOOL_NAMES).not.toContain("send_agent_message");
  });

  it("routes paid image generation through explicit confirmation", () => {
    for (const name of ["generate_image", "edit_image"]) {
      const tool = ASSISTANT_TOOLS.find((item) => item.name === name);
      expect(tool?.mutating).toBe(true);
      expect(MUTATING_TOOL_NAMES).toContain(name);
      expect(READ_ONLY_TOOL_NAMES).not.toContain(name);
    }
  });

  it("keeps the read-only and mutating registries disjoint", () => {
    const readOnly = new Set(READ_ONLY_TOOL_NAMES);

    for (const toolName of MUTATING_TOOL_NAMES) {
      expect(readOnly.has(toolName)).toBe(false);
    }
  });
});
