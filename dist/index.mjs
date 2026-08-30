import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
const DEFAULT_CONFIG = {
	enabled: false,
	models: [
		"openai/gpt-5.4",
		"openai/gpt-5.5",
		"openai/gpt-5.6-sol",
		"openai/gpt-5.6-terra",
		"openai/gpt-5.6-luna",
		"openai-codex/gpt-5.4",
		"openai-codex/gpt-5.5",
		"openai-codex/gpt-5.6-sol",
		"openai-codex/gpt-5.6-terra",
		"openai-codex/gpt-5.6-luna"
	],
	showStatus: true
};
function isObject$1(input) {
	return typeof input === "object" && input !== null && !Array.isArray(input);
}
/** Decode the small public config surface without pulling in a schema runtime. */
function decodeFastModeConfig(input) {
	if (!isObject$1(input)) throw new TypeError("expected a JSON object");
	const enabled = input["enabled"] ?? DEFAULT_CONFIG.enabled;
	const models = input["models"] ?? DEFAULT_CONFIG.models;
	const showStatus = input["showStatus"] ?? DEFAULT_CONFIG.showStatus;
	if (typeof enabled !== "boolean") throw new TypeError("\"enabled\" must be a boolean");
	if (!Array.isArray(models) || !models.every((model) => typeof model === "string")) throw new TypeError("\"models\" must be an array of strings");
	if (typeof showStatus !== "boolean") throw new TypeError("\"showStatus\" must be a boolean");
	return {
		enabled,
		models,
		showStatus
	};
}
function getAgentDir() {
	const configured = process.env["PI_CODING_AGENT_DIR"];
	if (configured === void 0 || configured.length === 0) return join(homedir(), ".pi", "agent");
	if (configured === "~") return homedir();
	if (configured.startsWith("~/") || process.platform === "win32" && configured.startsWith("~\\")) return join(homedir(), configured.slice(2));
	return configured;
}
function errorMessage(error) {
	return error instanceof Error ? error.message || error.name : String(error);
}
function isNotFound(error) {
	return error instanceof Error && "code" in error && error.code === "ENOENT";
}
/** Missing config is normal; malformed or unreadable config warns and falls back. */
async function loadFastModeConfig(ctx) {
	const file = join(getAgentDir(), "extensions", "fast-mode.json");
	try {
		const contents = await readFile(file, "utf8");
		return decodeFastModeConfig(JSON.parse(contents));
	} catch (error) {
		if (isNotFound(error)) return DEFAULT_CONFIG;
		if (ctx.hasUI) ctx.ui.notify(`Ignoring invalid fast-mode config: ${errorMessage(error)}`, "warning");
		return DEFAULT_CONFIG;
	}
}
//#endregion
//#region src/logic.ts
function modelKey(model) {
	return `${model.provider}/${model.id}`;
}
function isObject(input) {
	return typeof input === "object" && input !== null && !Array.isArray(input);
}
function applyOpenAIPriorityTier(payload) {
	return Object.hasOwn(payload, "service_tier") ? void 0 : {
		...payload,
		service_tier: "priority"
	};
}
const FAST_APPLICATORS = {
	"openai-responses": applyOpenAIPriorityTier,
	"openai-codex-responses": applyOpenAIPriorityTier
};
function checkEligibility(config, model) {
	if (model === void 0) return {
		eligible: false,
		message: "no model is selected"
	};
	const key = modelKey(model);
	if (!config.models.includes(key)) return {
		eligible: false,
		message: `${key} is not in the configured models`
	};
	const apply = FAST_APPLICATORS[model.api];
	if (apply === void 0) return {
		eligible: false,
		message: `the ${model.api} API has no fast-mode support`
	};
	return {
		eligible: true,
		apply
	};
}
/** Return a replacement request payload when fast mode applies. */
function applyFastMode(config, enabled, payload, model) {
	if (!enabled || model === void 0 || !isObject(payload) || payload["model"] !== model.id) return;
	const eligibility = checkEligibility(config, model);
	return eligibility.eligible ? eligibility.apply(payload) : void 0;
}
//#endregion
//#region src/statusline.ts
const WIDGET_KEY = "pi-plugins:statusline";
const REGISTRY_KEY = Symbol.for("@pi-plugins/statusline-registry");
function registry() {
	const store = globalThis;
	store[REGISTRY_KEY] ??= /* @__PURE__ */ new Map();
	return store[REGISTRY_KEY];
}
function compareEntries([leftKey], [rightKey]) {
	return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
}
function side(segments, align) {
	return [...segments].filter(([, segment]) => segment.align === align).toSorted(compareEntries).map(([, segment]) => segment.text).join(" · ");
}
/** Terminal columns of plain text (code points, no ANSI). */
function textWidth(text) {
	return [...text].length;
}
function truncate(text, columns) {
	return [...text].slice(0, columns).join("");
}
/**
* Lays out `left ... right` across `width`: left indented one column to match
* pi's built-in widget rows, right flush against the terminal edge to match
* pi's footer. Falls back to one truncated `left · right` run when too narrow.
*/
function renderLine(segments, width, theme) {
	const left = side(segments, "left");
	const right = side(segments, "right");
	const margin = Math.min(width, 1);
	const inner = width - margin;
	const gap = inner - textWidth(left) - textWidth(right);
	const minGap = left.length > 0 && right.length > 0 ? 2 : 0;
	const line = right.length > 0 && gap >= minGap ? `${left}${" ".repeat(gap)}${right}` : truncate([left, right].filter((text) => text.length > 0).join(" · "), Math.max(inner, 0));
	return " ".repeat(margin) + theme.fg("dim", line);
}
/**
* Adds, replaces (`segment`), or removes (`undefined`) a keyed segment on a
* single status line above the editor shared across pi-plugins extensions,
* instead of each plugin stacking its own widget row.
*/
function setStatuslineSegment(ctx, key, segment) {
	const segments = registry();
	if (segment === void 0) segments.delete(key);
	else segments.set(key, segment);
	if (!ctx.hasUI) return;
	if (segments.size === 0) {
		ctx.ui.setWidget(WIDGET_KEY, void 0);
		return;
	}
	ctx.ui.setWidget(WIDGET_KEY, (_tui, theme) => ({
		render: (width) => [renderLine(segments, width, theme)],
		invalidate: () => {}
	}));
}
//#endregion
//#region src/index.ts
const EXTENSION_ID = "fast-mode";
const COMMAND_ARGS = [
	"on",
	"off",
	"status"
];
/** Status-line segment shown above the editor while fast mode is active. */
const SEGMENT_KEY = EXTENSION_ID;
const SEGMENT_LABEL = "[fast mode]";
function fastMode(pi) {
	let config = DEFAULT_CONFIG;
	let enabled = false;
	function updateStatus(ctx) {
		if (!ctx.hasUI) return;
		const active = config.showStatus && enabled && checkEligibility(config, ctx.model).eligible;
		setStatuslineSegment(ctx, SEGMENT_KEY, active ? {
			text: SEGMENT_LABEL,
			align: "right"
		} : void 0);
	}
	function notifyState(ctx) {
		const model = ctx.model;
		const name = model?.name ?? "(none)";
		const eligibility = checkEligibility(config, model);
		let message;
		if (!enabled) message = `Fast mode is off. Current model: ${name}.`;
		else if (eligibility.eligible) message = `Fast mode is on for ${name}.`;
		else {
			const models = config.models.join(", ") || "none";
			message = `Fast mode is on, but inactive: ${eligibility.message}. Configured models: ${models}.`;
		}
		ctx.ui.notify(message, "info");
	}
	pi.on("session_start", async (_event, ctx) => {
		config = await loadFastModeConfig(ctx);
		enabled = pi.getFlag("fast") === true || config.enabled;
		updateStatus(ctx);
	});
	pi.on("model_select", (_event, ctx) => {
		updateStatus(ctx);
	});
	pi.on("before_provider_request", (event, ctx) => {
		return applyFastMode(config, enabled, event.payload, ctx.model);
	});
	pi.registerFlag("fast", {
		description: "Start with fast mode enabled",
		type: "boolean",
		default: false
	});
	pi.registerCommand("fast", {
		description: "Toggle fast mode (faster, costlier inference) for configured models",
		getArgumentCompletions: (prefix) => {
			const items = COMMAND_ARGS.filter((arg) => arg.startsWith(prefix)).map((arg) => ({
				value: arg,
				label: arg
			}));
			return items.length > 0 ? items : null;
		},
		handler: async (args, ctx) => {
			switch (args.trim().toLowerCase()) {
				case "":
					enabled = !enabled;
					updateStatus(ctx);
					notifyState(ctx);
					break;
				case "on":
					enabled = true;
					updateStatus(ctx);
					notifyState(ctx);
					break;
				case "off":
					enabled = false;
					updateStatus(ctx);
					notifyState(ctx);
					break;
				case "status":
					notifyState(ctx);
					break;
				default: ctx.ui.notify("Usage: /fast [on|off|status]", "warning");
			}
		}
	});
}
//#endregion
export { fastMode as default };

//# sourceMappingURL=index.mjs.map