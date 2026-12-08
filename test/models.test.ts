import type { CompanionButtonPresetDefinition, CompanionPresetDefinitions } from '@companion-module/base'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { listModelFixtures, loadModelDefinitions } from './helpers.js'

afterEach(() => {
	vi.unstubAllGlobals()
})

function buttonPresets(presets: CompanionPresetDefinitions): Array<[string, CompanionButtonPresetDefinition]> {
	return Object.entries(presets).filter(
		(entry): entry is [string, CompanionButtonPresetDefinition] => entry[1]?.type === 'button',
	)
}

function countByCategory(presets: CompanionPresetDefinitions): Record<string, number> {
	const counts: Record<string, number> = {}
	for (const [, preset] of buttonPresets(presets)) counts[preset.category] = (counts[preset.category] ?? 0) + 1
	return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)))
}

describe.each(listModelFixtures())('%s', (model) => {
	it('defines the expected actions, feedbacks, variables and presets', async () => {
		const { actions, feedbacks, presets, variables } = await loadModelDefinitions(model)
		expect({
			actions: Object.keys(actions).sort(),
			feedbacks: Object.keys(feedbacks).sort(),
			variables: variables.map((variable) => variable.variableId).sort(),
			presetsPerCategory: countByCategory(presets),
		}).toMatchSnapshot()
	})

	it('only has presets whose actions and feedbacks exist', async () => {
		const { actions, feedbacks, presets } = await loadModelDefinitions(model)
		const missing: string[] = []
		for (const [id, preset] of buttonPresets(presets)) {
			for (const step of preset.steps) {
				for (const action of [...step.down, ...step.up]) {
					if (!(action.actionId in actions)) missing.push(`${id}: action ${action.actionId}`)
				}
			}
			for (const feedback of preset.feedbacks) {
				if (!(feedback.feedbackId in feedbacks)) missing.push(`${id}: feedback ${feedback.feedbackId}`)
			}
		}
		expect(missing).toEqual([])
	})
})
