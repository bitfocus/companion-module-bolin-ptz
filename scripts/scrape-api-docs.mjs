// Scrapes the example requests and responses from Bolin's per-model API reference pages into
// test/fixtures/api/<model>/<Cmd>.json (gitignored, local test data), then summarises how the models
// differ into test/fixtures/api-surface.json (gitignored, for reviewing a model), and
// writes trimmed capability fixtures for the test models to test/fixtures/models/<model>.json (committed).
// Run by hand: yarn scrape:api [model-slug ...] | yarn scrape:api --offline

import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as prettier from 'prettier'

const BASE_URL = 'https://bolintechnology.com/api-support-models/'
const SEED_MODEL = 'range'
const REQUEST_DELAY_MS = 1000
const FIXTURES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'test', 'fixtures')
const OUT_DIR = join(FIXTURES_DIR, 'api')
const SURFACE_FILE = join(FIXTURES_DIR, 'api-surface.json')
// Video decoders that share the API but aren't supported by this module
const EXCLUDED_MODELS = new Set(['eg40dh', 'eg40f', 'eg40n'])
const MODELS_DIR = join(FIXTURES_DIR, 'models')
// One model per gamma/picture family, plus an EXU, for the per-model tests
const TEST_MODELS = ['exu-230h', 'n2-220x', 'range', 'sd530h']
// Capabilities whose Data the module reads; every other capability keeps only Type, Readonly and Description
const KEEP_DATA_FOR = new Set([
	'HDMIResolution',
	'Iris',
	'Level',
	'Mode',
	'NDFilter',
	'NearLimit',
	'RollPosition',
	'SDIResolution',
	'ShutterSpeed',
	'Speed',
	'SystemFormat',
	'TallyMode',
	'Volume',
	'VolumeLevel',
])

const prettierOptions = { ...(await prettier.resolveConfig(join(OUT_DIR, 'index.json'))), parser: 'json' }

async function formatJson(value) {
	return prettier.format(JSON.stringify(value, null, '\t'), prettierOptions)
}

async function fetchPage(slug) {
	const response = await fetch(BASE_URL + slug, { headers: { 'User-Agent': 'Mozilla/5.0 (api-docs-fixtures)' } })
	if (!response.ok) throw new Error(`${slug}: HTTP ${response.status}`)
	return response.text()
}

function decodeEntities(text) {
	return text
		.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
		.replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
		.replace(/&quot;/g, '"')
		.replace(/&#39;|&apos;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&nbsp;/g, ' ')
		.replace(/&amp;/g, '&')
}

function findModelSlugs(html) {
	const slugs = new Set()
	for (const match of html.matchAll(/api-support-models\/([a-z0-9-]+)/g)) slugs.add(match[1])
	return slugs
}

/**
 * Every example on the page is a <pre><code> block holding one JSON message with a "Cmd"
 */
function extractExamples(html) {
	const examples = new Map()
	const failures = []
	for (const match of html.matchAll(/<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/g)) {
		const text = decodeEntities(match[1].replace(/<[^>]+>/g, '')).trim()
		if (!text.startsWith('{')) continue
		let parsed
		try {
			parsed = JSON.parse(text)
		} catch (error) {
			failures.push({ snippet: text.slice(0, 80), error: error.message })
			continue
		}
		if (typeof parsed?.Cmd !== 'string') continue

		const variants = examples.get(parsed.Cmd) ?? []
		const serialized = JSON.stringify(parsed)
		if (!variants.some((variant) => JSON.stringify(variant) === serialized)) variants.push(parsed)
		examples.set(parsed.Cmd, variants)
	}
	return { examples, failures }
}

async function writeModel(slug, examples) {
	const dir = join(OUT_DIR, slug)
	await rm(dir, { recursive: true, force: true })
	await mkdir(dir, { recursive: true })
	const files = []
	for (const [cmd, variants] of [...examples].sort(([a], [b]) => a.localeCompare(b))) {
		for (const [index, variant] of variants.entries()) {
			const file = index === 0 ? `${cmd}.json` : `${cmd}.${index + 1}.json`
			await writeFile(join(dir, file), await formatJson(variant))
			files.push(file)
		}
	}
	return files
}

async function main() {
	const args = process.argv.slice(2)
	// --offline rebuilds the summary and test fixtures from the existing scrape without fetching
	if (args.includes('--offline')) {
		if (!existsSync(OUT_DIR)) {
			console.error(`✗ nothing scraped in ${OUT_DIR}: run yarn scrape:api first`)
			process.exitCode = 1
			return
		}
		await writeSurface()
		await writeTestModels()
		return
	}
	const requested = args
	const toVisit = requested.length > 0 ? [...requested] : [SEED_MODEL]
	const visited = new Set()
	const index = {}

	while (toVisit.length > 0) {
		const slug = toVisit.shift()
		if (visited.has(slug)) continue
		visited.add(slug)

		let html
		try {
			html = await fetchPage(slug)
		} catch (error) {
			console.error(`✗ ${slug}: ${error.message}`)
			index[slug] = { url: BASE_URL + slug, error: error.message }
			continue
		}

		// With no models named, follow the model links on each page to find them all
		if (requested.length === 0) {
			for (const found of findModelSlugs(html)) {
				if (!visited.has(found) && !EXCLUDED_MODELS.has(found)) toVisit.push(found)
			}
		}

		const { examples, failures } = extractExamples(html)
		const files = await writeModel(slug, examples)
		const hash = createHash('sha256')
			.update(JSON.stringify([...examples]))
			.digest('hex')
			.slice(0, 16)
		index[slug] = {
			url: BASE_URL + slug,
			commands: examples.size,
			files: files.length,
			contentHash: hash,
			...(failures.length > 0 ? { parseFailures: failures } : {}),
		}
		console.log(
			`✓ ${slug}: ${examples.size} commands, ${files.length} files${failures.length ? `, ${failures.length} unparseable examples` : ''}`,
		)

		if (toVisit.length > 0) await new Promise((resolve) => setTimeout(resolve, REQUEST_DELAY_MS))
	}

	// Scraping named models only updates their entries; a full run rewrites the index
	let existing = {}
	if (requested.length > 0) {
		try {
			existing = JSON.parse(await readFile(join(OUT_DIR, 'index.json'), 'utf8'))
		} catch {
			existing = {}
		}
	} else {
		const stale = (await readdir(OUT_DIR, { withFileTypes: true }).catch(() => []))
			.filter((entry) => entry.isDirectory() && !visited.has(entry.name))
			.map((entry) => entry.name)
		for (const name of stale) {
			await rm(join(OUT_DIR, name), { recursive: true, force: true })
			console.log(`- removed ${name} (no longer scraped)`)
		}
	}
	const merged = { ...existing, ...index }
	const sorted = Object.fromEntries(
		Object.keys(merged)
			.sort()
			.map((key) => [key, merged[key]]),
	)
	await mkdir(OUT_DIR, { recursive: true })
	await writeFile(join(OUT_DIR, 'index.json'), await formatJson(sorted))

	await writeSurface()
	await writeTestModels()
}

// Marks a value that should stay on one line in the formatted output
const INLINE_MARKER = '\u0000inline:'

function trimCapabilities(content, key) {
	if (Array.isArray(content)) return content.map((item) => trimCapabilities(item, key))
	if (!content || typeof content !== 'object') return content
	if (typeof content.Type === 'string') {
		const { Data, ...rest } = content
		const trimmed = KEEP_DATA_FOR.has(key) && Data !== undefined ? { ...rest, Data } : rest
		return INLINE_MARKER + JSON.stringify(trimmed)
	}
	return Object.fromEntries(
		Object.entries(content)
			.filter(([childKey]) => childKey !== 'Status')
			.map(([childKey, value]) => [childKey, trimCapabilities(value, childKey)]),
	)
}

/**
 * Writes each test model's capability responses (and system info), trimmed to what the module reads,
 * keyed by command without its Asw prefix, e.g. GetImageCapabilities
 */
async function writeTestModels() {
	await mkdir(MODELS_DIR, { recursive: true })
	for (const model of TEST_MODELS) {
		const dir = join(OUT_DIR, model)
		const files = await readdir(dir).catch(() => null)
		if (!files) {
			console.error(`✗ test model ${model} has not been scraped`)
			continue
		}
		const fixture = {}
		for (const file of files.filter((name) => /^AswGet\w*Capabilities\.json$/.test(name)).sort()) {
			const message = JSON.parse(await readFile(join(dir, file), 'utf8'))
			fixture[file.slice('Asw'.length, -'.json'.length)] = trimCapabilities(message.Content, '')
		}
		const systemInfo = JSON.parse(await readFile(join(dir, 'AswGetSystemInfo.json'), 'utf8'))
		delete systemInfo.Content.Status
		fixture.GetSystemInfo = systemInfo.Content

		const json = JSON.stringify(fixture, null, '\t').replace(/"\\u0000inline:((?:[^"\\]|\\.)*)"/g, (_, escaped) =>
			JSON.parse(`"${escaped}"`),
		)
		await writeFile(join(MODELS_DIR, `${model}.json`), await prettier.format(json, prettierOptions))
	}
	console.log(`Test fixtures: ${TEST_MODELS.join(', ')}`)
}

function describeCapability(cap) {
	const data = Array.isArray(cap.Data)
		? cap.Data.filter((item) => item && 'Value' in item)
				.map((item) => `${item.Value}: ${item.Description}`)
				.join(', ')
		: cap.Data && typeof cap.Data === 'object'
			? `${cap.Data.Min}..${cap.Data.Max}`
			: ''
	return `${cap.Type}${cap.Readonly ? ' (read-only)' : ''}${data ? ` ${data}` : ''}`
}

function collectCapabilities(content, path, onField) {
	if (!content || typeof content !== 'object' || Array.isArray(content)) return
	if (typeof content.Type === 'string') {
		onField(path, describeCapability(content))
		return
	}
	for (const [key, value] of Object.entries(content)) {
		if (key !== 'Status') collectCapabilities(value, path ? `${path}.${key}` : key, onField)
	}
}

/**
 * Lists the commands and capability fields that are not the same on every model, each variant with the models
 * that have it. Models are kept as one string so each variant stays on one line.
 */
async function writeSurface() {
	const models = (await readdir(OUT_DIR, { withFileTypes: true }))
		.filter((entry) => entry.isDirectory() && !EXCLUDED_MODELS.has(entry.name))
		.map((entry) => entry.name)
		.sort()

	const commandModels = new Map()
	const capabilityVariants = new Map()
	for (const model of models) {
		for (const file of (await readdir(join(OUT_DIR, model))).sort()) {
			if (!/^[A-Za-z]+\.json$/.test(file)) continue
			const cmd = file.slice(0, -'.json'.length)
			commandModels.set(cmd, [...(commandModels.get(cmd) ?? []), model])
			if (!/^AswGet\w*Capabilities$/.test(cmd)) continue

			const message = JSON.parse(await readFile(join(OUT_DIR, model, file), 'utf8'))
			collectCapabilities(message.Content, '', (field, description) => {
				const key = `${cmd} ${field}`
				const variants = capabilityVariants.get(key) ?? new Map()
				variants.set(description, [...(variants.get(description) ?? []), model])
				capabilityVariants.set(key, variants)
			})
		}
	}

	const surface = { models, commands: {}, capabilities: {} }
	for (const [cmd, having] of [...commandModels].sort(([a], [b]) => a.localeCompare(b))) {
		if (having.length < models.length) surface.commands[cmd] = having.join(', ')
	}
	for (const [key, variants] of [...capabilityVariants].sort(([a], [b]) => a.localeCompare(b))) {
		const having = [...variants.values()].flat()
		if (variants.size === 1 && having.length === models.length) continue
		const [cmd, field] = key.split(' ')
		const entry = Object.fromEntries([...variants].map(([description, list]) => [description, list.join(', ')]))
		const missing = models.filter((model) => !having.includes(model))
		if (missing.length > 0) entry['(missing)'] = missing.join(', ')
		surface.capabilities[cmd] ??= {}
		surface.capabilities[cmd][field] = entry
	}

	await writeFile(SURFACE_FILE, await formatJson(surface))
	const fieldCount = Object.values(surface.capabilities).reduce((n, fields) => n + Object.keys(fields).length, 0)
	console.log(`Summary: ${Object.keys(surface.commands).length} commands and ${fieldCount} capability fields differ`)
}

await main()
