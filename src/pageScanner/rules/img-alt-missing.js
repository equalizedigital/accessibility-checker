/**
 * Rule to check if images have missing alt text.
 * Based on WCAG 1.1.1 Non-text Content (Level A)
 */

export default {
	id: 'img_alt_missing',
	impact: 'critical',
	selector: 'img:not([role~="none"]):not([role~="presentation"]), input[type="image"]:not([role~="none"]):not([role~="presentation"])',
	excludeHidden: true,
	any: [],
	all: [],
	none: [ 'img_alt_missing_check' ],
	tags: [ 'wcag1a', 'wcag111', 'cat.text-alternatives' ],
	metadata: {
		description: 'Ensures images have alt text',
		help: 'Images must have an alt attribute',
		helpUrl: 'https://www.w3.org/WAI/WCAG21/Understanding/non-text-content.html',
	},
};
