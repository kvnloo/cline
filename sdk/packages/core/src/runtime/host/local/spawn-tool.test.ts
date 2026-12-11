import type { AgentTool } from "@cline/shared";
import { describe, expect, it, vi } from "vitest";
import type { CoreSessionConfig } from "../../../types/config";
import {
	createSessionSpawnTool,
	DEFAULT_MAX_SUBAGENT_DEPTH,
	type SpawnToolDeps,
} from "./spawn-tool";

type SpawnInput = { systemPrompt: string; task: string };
type SubAgentToolsFactory = (
	input: SpawnInput,
	context: unknown,
) => AgentTool[];

const spawnMock = vi.hoisted(() => ({
	factories: [] as SubAgentToolsFactory[],
}));

vi.mock("../../../extensions/tools/team", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../../extensions/tools/team")>()),
	createSpawnAgentTool: (cfg: {
		createSubAgentTools: SubAgentToolsFactory;
	}) => {
		spawnMock.factories.push(cfg.createSubAgentTools);
		return {
			name: "spawn_agent",
			execute: async () => ({ text: "ok" }),
			createSubAgentTools: cfg.createSubAgentTools,
		};
	},
}));

const deps = {} as unknown as SpawnToolDeps;
const input: SpawnInput = { systemPrompt: "sys", task: "task" };

function config(maxSubAgentDepth?: number): CoreSessionConfig {
	return {
		enableTools: false,
		enableSpawnAgent: true,
		maxSubAgentDepth,
	} as unknown as CoreSessionConfig;
}

/** Walk `levels` spawn_agent hops down from a root spawn tool. */
function descend(root: AgentTool, levels: number): AgentTool {
	let tool = root;
	for (let i = 0; i < levels; i++) {
		const factory = (
			tool as unknown as { createSubAgentTools: SubAgentToolsFactory }
		).createSubAgentTools;
		const child = factory(input, {}).find((t) => t.name === "spawn_agent");
		if (!child) throw new Error(`no spawn_agent at level ${i + 1}`);
		tool = child;
	}
	return tool;
}

const run = (tool: AgentTool) =>
	tool.execute(input, { agentId: "a", iteration: 1 } as never);

describe("createSessionSpawnTool depth limit", () => {
	it("allows nested delegation up to the cap", async () => {
		const root = createSessionSpawnTool(deps, config(2), "root");
		await expect(run(root)).resolves.toEqual({ text: "ok" });
		await expect(run(descend(root, 1))).resolves.toEqual({ text: "ok" });
	});

	it("rejects spawning past the cap with a clear error", async () => {
		const root = createSessionSpawnTool(deps, config(2), "root");
		await expect(run(descend(root, 2))).rejects.toThrow(
			/depth limit reached \(maxSubAgentDepth=2\)/,
		);
	});

	it("uses the default cap and tracks depth per session", async () => {
		const a = createSessionSpawnTool(deps, config(), "a");
		const b = createSessionSpawnTool(deps, config(), "b");
		const deepA = descend(a, DEFAULT_MAX_SUBAGENT_DEPTH);
		await expect(run(deepA)).rejects.toThrow(/depth limit reached/);
		await expect(run(descend(b, 1))).resolves.toEqual({ text: "ok" });
	});
});
