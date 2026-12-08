import { describe, expect, it } from 'vitest'
import { getExposureModeChoices } from '../src/constants.js'
import {
	buildIrisMapFromCapabilities,
	getNestedCapability,
	parseEnumCapabilityChoices,
	parseRangeCapability,
	selectCommonFStops,
} from '../src/utils.js'
import { loadModelFixture } from './helpers.js'

const labels = (...values: string[]) => values.map((label) => ({ label }))

describe('selectCommonFStops', () => {
	it('keeps labels that are already standard f-stops', () => {
		const items = labels('F1.6', 'F2.0', 'F2.8', 'F4', 'F11', 'Close')
		expect(selectCommonFStops(items)).toEqual(items)
	})

	it('picks the nearest value to each standard stop from fine-grained labels', () => {
		const items = labels('F1.61', 'F1.70', 'F1.80', 'F1.89', 'F1.99', 'F2.08', 'F2.18')
		expect(selectCommonFStops(items).map((item) => item.label)).toEqual(['F1.61', 'F1.80', 'F1.99', 'F2.18'])
	})

	it('drops values more than 5% from any standard stop, and labels that are not f-stops', () => {
		expect(selectCommonFStops(labels('F3.0', 'Auto')).map((item) => item.label)).toEqual([])
	})

	it('keeps Close in any case', () => {
		expect(selectCommonFStops(labels('CLOSE')).map((item) => item.label)).toEqual(['CLOSE'])
	})
})

describe('buildIrisMapFromCapabilities', () => {
	it('maps RANGE iris values to standard stops', () => {
		const { GetImageCapabilities } = loadModelFixture('range')
		const { irisMap, irisRange } = buildIrisMapFromCapabilities(GetImageCapabilities)
		expect(irisRange).toBeNull()
		expect(Object.values(irisMap ?? {})).toEqual([
			'F1.61',
			'F1.80',
			'F1.99',
			'F2.18',
			'F2.36',
			'F2.84',
			'F3.21',
			'F3.50',
			'F3.97',
			'F4.53',
			'F5.01',
			'F5.57',
			'F6.33',
			'F7.08',
		])
	})

	it('reads a range-type iris', () => {
		const content = { ExposureInfo: { Iris: { Type: 'range', Data: { Min: 0, Max: 254 } } } }
		expect(buildIrisMapFromCapabilities(content)).toEqual({ irisMap: null, irisRange: { min: 0, max: 254 } })
	})
})

describe('parseRangeCapability', () => {
	it('reads Min and Max', () => {
		expect(parseRangeCapability({ Type: 'range', Data: { Min: -90, Max: 180 } })).toEqual({ min: -90, max: 180 })
	})

	it('returns null for other types, missing bounds, or no capability', () => {
		expect(parseRangeCapability({ Type: 'enum', Data: [] })).toBeNull()
		expect(parseRangeCapability({ Type: 'range', Data: { Min: 0 } })).toBeNull()
		expect(parseRangeCapability(null)).toBeNull()
	})
})

describe('parseEnumCapabilityChoices', () => {
	it('returns choices sorted by value, skipping malformed entries', () => {
		const cap = {
			Type: 'enum',
			Data: [
				{ Value: 2, Description: 'High' },
				{},
				{ Value: 0, Description: 'Low' },
				{ Value: '1', Description: 'Mid' },
			],
		}
		expect(parseEnumCapabilityChoices(cap)).toEqual([
			{ id: 0, label: 'Low' },
			{ id: 2, label: 'High' },
		])
	})

	it('returns null for non-enum or empty capabilities', () => {
		expect(parseEnumCapabilityChoices({ Type: 'range', Data: { Min: 0, Max: 1 } })).toBeNull()
		expect(parseEnumCapabilityChoices({ Type: 'enum', Data: [] })).toBeNull()
		expect(parseEnumCapabilityChoices(undefined)).toBeNull()
	})
})

describe('getNestedCapability', () => {
	const content = { GammaInfo: { Mode: { Type: 'enum', Data: [] }, Note: 'text' } }

	it('finds a capability by parent and field', () => {
		expect(getNestedCapability(content, 'GammaInfo', 'Mode')).toEqual({ Type: 'enum', Data: [] })
	})

	it('returns null when the parent or field is missing, or the value is not a capability', () => {
		expect(getNestedCapability(content, 'ExposureInfo', 'Mode')).toBeNull()
		expect(getNestedCapability(content, 'GammaInfo', 'Level')).toBeNull()
		expect(getNestedCapability(content, 'GammaInfo', 'Note')).toBeNull()
		expect(getNestedCapability(null, 'GammaInfo', 'Mode')).toBeNull()
	})
})

describe('getExposureModeChoices', () => {
	it('offers every known mode when the camera does not report them', () => {
		expect(getExposureModeChoices(null).map((mode) => mode.label)).toEqual([
			'Auto',
			'Manual',
			'ShutterPri',
			'IrisPri',
			'GainPri',
		])
	})

	it('offers only the modes the camera reports', () => {
		expect(getExposureModeChoices([{ id: 0 }, { id: 1 }, { id: 3 }]).map((mode) => mode.label)).toEqual([
			'Auto',
			'Manual',
			'IrisPri',
		])
	})
})
