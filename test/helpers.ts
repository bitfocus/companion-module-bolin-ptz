import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
	CompanionActionDefinitions,
	CompanionFeedbackDefinitions,
	CompanionPresetDefinitions,
	CompanionVariableDefinition,
} from '@companion-module/base'
import { vi } from 'vitest'
import { UpdateActions } from '../src/actions.js'
import { BolinCamera } from '../src/api.js'
import { UpdateFeedbacks } from '../src/feedbacks.js'
import type { BolinModuleInstance } from '../src/main.js'
import { UpdatePresets } from '../src/presets.js'
import { UpdateVariableDefinitions } from '../src/variables.js'

const MODELS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'models')

/** A model's trimmed capability responses, keyed by command without its Req/Asw prefix (e.g. GetImageCapabilities) */
export type ModelFixture = Record<string, Record<string, unknown>>

export function listModelFixtures(): string[] {
	return readdirSync(MODELS_DIR)
		.filter((file) => file.endsWith('.json'))
		.map((file) => file.slice(0, -'.json'.length))
		.sort()
}

export function loadModelFixture(model: string): ModelFixture {
	return JSON.parse(readFileSync(join(MODELS_DIR, `${model}.json`), 'utf8')) as ModelFixture
}

function jsonResponse(body: unknown, headers: Record<string, string>): Response {
	return new Response(JSON.stringify(body), {
		status: 200,
		headers: { 'Content-Type': 'application/json', ...headers },
	})
}

/**
 * Stands in for the camera: answers each Req* command from the fixture, and fails the rest the way a camera
 * does for an unsupported command
 */
function createFetchStub(fixture: ModelFixture): typeof fetch {
	const systemInfo = fixture.GetSystemInfo?.SystemInfo as { ModelName?: string } | undefined
	return async (input, init) => {
		const path = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).pathname

		if (path === '/apiv2/login') {
			return jsonResponse({ Cmd: 'AswHttpLogin', Content: { Status: 0, Token: { Value: 'test-token' } } }, {})
		}
		if (path.startsWith('/apiv2/')) {
			const { Cmd } = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as { Cmd: string }
			const key = Cmd.replace(/^Req/, '')
			const content = fixture[key]
			if (content) return jsonResponse({ Cmd: `Asw${key}`, Content: { ...content, Status: 0 } }, {})
			return jsonResponse({ Cmd: `Asw${key}`, Content: { Status: 1, Errors: [{ ErrorCode: 109 }] } }, {})
		}
		// The separate /api/* session used for EXU detection and EXU controls
		if (path === '/api/user/login') return jsonResponse({}, { 'Set-Cookie': 'session=test; Path=/' })
		if (path === '/api/general/feature') return jsonResponse({ model: systemInfo?.ModelName, status: 0 }, {})
		return jsonResponse({}, {})
	}
}

export interface ModelDefinitions {
	actions: CompanionActionDefinitions
	feedbacks: CompanionFeedbackDefinitions
	presets: CompanionPresetDefinitions
	variables: CompanionVariableDefinition[]
	camera: BolinCamera
}

/**
 * Connects a camera to the model's fixture, loads its capabilities and state as the module does on connect,
 * and returns the definitions the module produced for it
 */
export async function loadModelDefinitions(model: string): Promise<ModelDefinitions> {
	vi.stubGlobal('fetch', createFetchStub(loadModelFixture(model)))
	try {
		const result = { actions: {}, feedbacks: {}, presets: {}, variables: [] } as Omit<ModelDefinitions, 'camera'>
		const self = {
			camera: null as BolinCamera | null,
			ptSpeed: 128,
			zoomSpeed: 5,
			zoomLocked: false,
			traceRecording: new Map<number, boolean>(),
			traceActive: new Map<number, boolean>(),
			log: () => {},
			checkFeedbacks: () => {},
			setVariableValues: () => {},
			setActionDefinitions: (definitions: CompanionActionDefinitions) => (result.actions = definitions),
			setFeedbackDefinitions: (definitions: CompanionFeedbackDefinitions) => (result.feedbacks = definitions),
			setPresetDefinitions: (definitions: CompanionPresetDefinitions) => (result.presets = definitions),
			setVariableDefinitions: (definitions: CompanionVariableDefinition[]) => (result.variables = definitions),
			updateModuleComponents: () => {},
		}
		const instance = self as unknown as BolinModuleInstance

		const camera = new BolinCamera({ host: 'camera.test', port: 80, username: 'admin' }, 'password', instance)
		self.camera = camera
		await camera.login()
		await camera.getCameraCapabilities()
		await camera.fetchAllCameraInfo()

		UpdateActions(instance)
		UpdateFeedbacks(instance)
		UpdatePresets(instance)
		UpdateVariableDefinitions(instance)
		return { ...result, camera }
	} finally {
		vi.unstubAllGlobals()
	}
}
