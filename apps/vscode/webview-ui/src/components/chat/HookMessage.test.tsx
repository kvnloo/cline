import type { ClineMessage } from "@shared/ExtensionMessage"
import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import HookMessage from "./HookMessage"

vi.mock("@/services/grpc-client", () => ({ TaskServiceClient: { cancelTask: vi.fn() } }))
vi.mock("../common/CodeBlock", () => ({ CHAT_ROW_EXPANDED_BG_COLOR: "transparent" }))

function renderHook(metadata: Record<string, unknown>) {
	const message = { ts: Date.now(), type: "say", say: "hook_status", text: JSON.stringify(metadata) } as ClineMessage
	return render(<HookMessage CommandOutput={() => null} message={message} />)
}

describe("HookMessage cancellation reason", () => {
	it.each(["TaskStart", "UserPromptSubmit", "PreToolUse"])("shows the %s cancellation reason", (hookName) => {
		renderHook({ hookName, status: "cancelled", reason: `${hookName} blocked: no secrets` })

		expect(screen.getByText("Aborted")).toBeTruthy()
		expect(screen.getByText(`${hookName} blocked: no secrets`)).toBeTruthy()
	})

	it("shows only Aborted when no reason was provided", () => {
		const { container } = renderHook({ hookName: "UserPromptSubmit", status: "cancelled" })

		expect(screen.getByText("Aborted")).toBeTruthy()
		expect(container.textContent).not.toContain("blocked")
	})

	it("ignores a reason on a non-cancelled hook", () => {
		renderHook({ hookName: "PreToolUse", status: "completed", reason: "stale reason" })

		expect(screen.queryByText("stale reason")).toBeNull()
	})
})
