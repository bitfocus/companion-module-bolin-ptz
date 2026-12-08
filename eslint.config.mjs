import { generateEslintConfig } from '@companion-module/tools/eslint/config.mjs'

const baseConfig = await generateEslintConfig({
	enableTypescript: true,
})

export default [
	...baseConfig,
	{
		// Dev-only scripts and tests, not part of the published module
		files: ['scripts/**', 'test/**'],
		rules: {
			'n/no-unpublished-import': 'off',
		},
	},
]
