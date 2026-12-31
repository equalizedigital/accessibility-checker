export default {
	id: 'aria_broken_reference',
	impact: 'serious',
	selector: '[aria-labelledby], [aria-describedby], [aria-owns]',
	excludeHidden: true,
	tags: [

	],
	metadata: {
		description: 'Ensures ARIA attributes reference existing elements',
		help: 'ARIA attributes that reference other elements must point to elements that exist in the DOM',
	},
	// Each of them, so that a good label doesn't hide a broken description
	all: [ 'aria_label_not_found', 'aria_describedby_not_found', 'aria_owns_not_found' ],
	any: [],
	none: [],
};
