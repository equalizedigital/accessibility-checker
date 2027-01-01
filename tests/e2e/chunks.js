/* global module, process, __dirname */
'use strict';

/**
 * E2E chunk map and changed-file selector.
 *
 * The Playwright suite is split into feature chunks. A changed file maps to the
 * chunk(s) whose specs exercise it, so a PR can run only the relevant chunks
 * instead of the full suite. Shared harness and plugin-bootstrap changes map to
 * all chunks, and any unrecognised path falls back to all as a safe default.
 *
 * Chunks are partitioned spec files: every `tests/e2e/*.spec.js` belongs to
 * exactly one chunk. `--list`, `--changed-file`, `--base/--head` and
 * `--github-output` are the CLI entry points used by `e2e-tests.yml`.
 */

const fs = require( 'fs' );
const path = require( 'path' );
const { execFileSync } = require( 'child_process' );

const REPO_ROOT = path.resolve( __dirname, '..', '..' );

/** @type {Record<string, string[]>} */
const CHUNKS = {
	settings: [
		'settings.spec.js',
		'site-settings.spec.js',
		'simplified-summary.spec.js',
		'admin-settings-content.spec.js',
		'admin-settings-sanitise.spec.js',
		'admin-settings-scan.spec.js',
		'admin-settings-system.spec.js',
		'admin-posttype-purge.spec.js',
	],
	'scan-rules': [
		'scanner-rules.spec.js',
	],
	'scan-results': [
		'scan-results-api.spec.js',
		'rest-contract.spec.js',
		'dismiss-api.spec.js',
		'dismissal-persistence.spec.js',
		'dismissal-scenarios.spec.js',
		'admin-dashboard-widget.spec.js',
		'admin-site-health.spec.js',
	],
	editor: [
		'block-editor-metabox.spec.js',
		'admin-details-ignore.spec.js',
		'admin-ajax-panels.spec.js',
		'gutenberg.spec.js',
		'dismiss.spec.js',
		'site-editor.spec.js',
		'elementor.spec.js',
	],
	highlighter: [
		'highlighter.spec.js',
		'highlighter-panel.spec.js',
		'highlighter-panel-flows.spec.js',
		'highlighter-matching.spec.js',
		'highlighter-menu.spec.js',
		'highlighter-dismiss.spec.js',
		'highlighter-keyboard.spec.js',
		'highlighter-interactions.spec.js',
		'highlighter-description-rules.spec.js',
		'highlighter-security.spec.js',
	],
	fixes: [
		'fixes.spec.js',
		'fixes-frontend.spec.js',
		'admin-fixes-settings.spec.js',
		'highlighter-fixes-modal.spec.js',
	],
	admin: [
		'admin.spec.js',
		'admin-screens.spec.js',
		'admin-welcome.spec.js',
		'admin-notices-toolbar-plugins.spec.js',
		'admin-notice-suppression.spec.js',
		'admin-keyboard.spec.js',
		'admin-ui.spec.js',
		'email-opt-in.spec.js',
	],
	roles: [
		'roles.spec.js',
	],
	pro: [
		'pro-paths.spec.js',
	],
};

const ALL_CHUNKS = Object.keys( CHUNKS );

/** Every spec file belongs to exactly one chunk. */
const SPEC_TO_CHUNK = new Map();
for ( const [ chunk, files ] of Object.entries( CHUNKS ) ) {
	for ( const file of files ) {
		if ( SPEC_TO_CHUNK.has( file ) ) {
			throw new Error( `${ file } is listed in both ${ SPEC_TO_CHUNK.get( file ) } and ${ chunk }.` );
		}
		SPEC_TO_CHUNK.set( file, chunk );
	}
}

/**
 * Patterns that require the full suite. Checked before ignore/path rules so a
 * shared harness file that also looks like documentation still runs everything.
 */
const ALL_PATTERNS = [
	// Plugin bootstrap and globally used PHP.
	'accessibility-checker.php',
	'uninstall.php',
	'includes/activation.php',
	'includes/deactivation.php',
	'includes/helper-functions.php',
	'includes/deprecated/**',
	'includes/classes/class-plugin.php',
	'admin/class-admin.php',
	'admin/class-update-database.php',
	// Build and environment configuration.
	'.wp-env.json',
	'package.json',
	'package-lock.json',
	'composer.json',
	'composer.lock',
	'webpack.config.js',
	'.github/workflows/e2e-tests.yml',
	// Shared e2e harness and selector.
	'tests/e2e/chunks.js',
	'tests/e2e/e2e-fixtures.js',
	'tests/e2e/e2e-admin.js',
	'tests/e2e/e2e-helpers.php',
	'tests/e2e/helpers.js',
	'tests/e2e/global-setup.js',
	'tests/e2e/global-teardown.js',
	'tests/e2e/playwright.config.js',
];

/** Paths that cannot affect the e2e suite. */
const IGNORE_PATTERNS = [
	'**/*.md',
	'docs/**',
	'languages/**',
	'tests/phpunit/**',
	'tests/jest/**',
	'tests/e2e/.auth/**',
	'tests/e2e/test-results/**',
	'.claude/**',
	'.coderabbit.yaml',
	'.editorconfig',
	'.gitignore',
	'.husky/**',
	'.stylelintignore',
	'.stylelintrc.json',
	'.eslintrc',
	'.babelrc',
	'.travis.yml',
	'.github/**',
	'changelog.txt',
	'readme.txt',
	'LICENSE.txt',
	'phpcs.xml',
	'phpstan.neon',
	'phpunit*.xml*',
	'run-composer.sh',
	'docker-compose.yml',
	'scripts/**',
	'tools/**',
	'build/**',
	'dist/**',
	'test-results/**',
];

/**
 * Source path patterns mapped to chunks. First matching rule wins, so put more
 * specific paths before broad directory rules. A change that spans surfaces
 * (REST, dismiss reasons, scans) lists every chunk it affects.
 */
const PATH_RULES = [
	// Fix settings modal lives in the highlighter bundle but belongs to fixes too.
	{ patterns: [ 'src/frontendHighlighterApp/fixesModal.js' ], chunks: [ 'highlighter', 'fixes' ] },
	{ patterns: [ 'src/common/saveFixSettingsRest.js' ], chunks: [ 'fixes', 'highlighter', 'editor' ] },
	{ patterns: [ 'src/common/settings-pro-callout.js' ], chunks: [ 'settings', 'admin' ] },
	{ patterns: [ 'src/common/helpers.js' ], chunks: [ 'editor' ] },
	{ patterns: [ 'src/common/sass/_fix-settings.scss' ], chunks: [ 'fixes' ] },

	// Settings.
	{ patterns: [ 'includes/options-page.php' ], chunks: [ 'settings' ] },
	{ patterns: [ 'includes/classes/class-simplified-summary.php' ], chunks: [ 'settings' ] },
	{ patterns: [ 'includes/classes/Shortcodes/**' ], chunks: [ 'settings' ] },
	{ patterns: [ 'includes/classes/Blocks/**' ], chunks: [ 'settings' ] },
	{ patterns: [ 'includes/blocks/**' ], chunks: [ 'settings' ] },
	{ patterns: [ 'admin/class-settings.php' ], chunks: [ 'settings' ] },
	{ patterns: [ 'admin/class-accessibility-statement.php' ], chunks: [ 'settings' ] },
	{ patterns: [ 'includes/classes/class-accessibility-statement.php' ], chunks: [ 'settings' ] },
	{ patterns: [ 'admin/AdminPage/AccessibilityReportsPage.php' ], chunks: [ 'settings' ] },
	{ patterns: [ 'src/simplifiedSummaryBlock/**' ], chunks: [ 'settings' ] },
	{ patterns: [ 'src/admin/settings/**' ], chunks: [ 'settings' ] },
	{ patterns: [ 'partials/settings-page.php' ], chunks: [ 'settings' ] },
	{ patterns: [ 'admin/class-purge-post-data.php' ], chunks: [ 'settings', 'scan-results' ] },

	// Rules and scanner engine.
	{ patterns: [ 'src/pageScanner/rules/**', 'src/pageScanner/checks/**' ], chunks: [ 'scan-rules', 'highlighter', 'editor', 'scan-results' ] },
	{ patterns: [ 'src/pageScanner/config/**', 'src/pageScanner/index.js', 'src/pageScanner/helpers/**', 'src/pageScanner/utils/**' ], chunks: [ 'scan-rules', 'highlighter', 'editor', 'scan-results' ] },
	{ patterns: [ 'includes/classes/Rules/**' ], chunks: [ 'scan-rules', 'highlighter', 'editor', 'scan-results' ] },
	{ patterns: [ 'includes/wcag.php' ], chunks: [ 'scan-rules', 'highlighter', 'editor', 'scan-results' ] },

	// Scan results, stats, dismissals and REST contracts.
	{ patterns: [ 'admin/class-insert-rule-data.php' ], chunks: [ 'scan-results' ] },
	{ patterns: [ 'admin/class-issues-query.php' ], chunks: [ 'scan-results' ] },
	{ patterns: [ 'admin/class-orphaned-issues-cleanup.php' ], chunks: [ 'scan-results' ] },
	{ patterns: [ 'admin/class-summary-generator.php', 'includes/classes/class-summary-generator.php' ], chunks: [ 'scan-results' ] },
	{ patterns: [ 'admin/class-scans-stats.php' ], chunks: [ 'scan-results', 'admin' ] },
	{ patterns: [ 'admin/class-helpers.php' ], chunks: [ 'scan-results' ] },
	{ patterns: [ 'admin/IssueMatcher.php', 'admin/IssueSignature.php' ], chunks: [ 'scan-results', 'editor', 'highlighter' ] },
	{ patterns: [ 'admin/class-dismiss-reasons.php' ], chunks: [ 'scan-results', 'highlighter', 'editor' ] },
	{ patterns: [ 'admin/class-post-save.php' ], chunks: [ 'editor', 'scan-results' ] },
	{ patterns: [ 'admin/class-rest-api.php' ], chunks: [ 'scan-results', 'highlighter', 'roles' ] },

	// Editor / meta box / sidebar / admin ajax panels.
	{ patterns: [ 'src/editorApp/**' ], chunks: [ 'editor' ] },
	{ patterns: [ 'src/sidebar/**' ], chunks: [ 'editor' ] },
	{ patterns: [ 'src/issueModal/**' ], chunks: [ 'editor' ] },
	{ patterns: [ 'src/sharedComponents/**' ], chunks: [ 'editor' ] },
	{ patterns: [ 'src/srOnlyFormat/**' ], chunks: [ 'editor' ] },
	{ patterns: [ 'src/admin/details/**' ], chunks: [ 'editor' ] },
	{ patterns: [ 'src/admin/summary/**' ], chunks: [ 'editor', 'fixes' ] },
	{ patterns: [ 'admin/class-meta-boxes.php' ], chunks: [ 'editor' ] },
	{ patterns: [ 'admin/class-scans-stats.php' ], chunks: [ 'scan-results', 'admin' ] },
	{ patterns: [ 'admin/class-ajax.php' ], chunks: [ 'editor', 'scan-results', 'roles' ] },
	{ patterns: [ 'admin/class-ignore-ui.php' ], chunks: [ 'editor', 'roles' ] },
	{ patterns: [ 'partials/custom-meta-box.php' ], chunks: [ 'editor' ] },
	{ patterns: [ 'includes/classes/class-lazyload-filter.php' ], chunks: [ 'editor', 'highlighter' ] },

	// Front-end highlighter.
	{ patterns: [ 'src/frontendHighlighterApp/**' ], chunks: [ 'highlighter' ] },
	{ patterns: [ 'admin/class-frontend-highlight.php' ], chunks: [ 'highlighter', 'roles' ] },
	{ patterns: [ 'includes/classes/class-enqueue-frontend.php' ], chunks: [ 'highlighter', 'fixes' ] },

	// Fixes.
	{ patterns: [ 'includes/classes/Fixes/**' ], chunks: [ 'fixes' ] },
	{ patterns: [ 'src/frontendFixes/**' ], chunks: [ 'fixes' ] },
	{ patterns: [ 'src/admin/fixes-page/**' ], chunks: [ 'fixes' ] },
	{ patterns: [ 'admin/AdminPage/FixesPage.php', 'admin/AdminPage/FixesSettingType/**' ], chunks: [ 'fixes' ] },
	{ patterns: [ 'partials/admin-page/fixes-page.php' ], chunks: [ 'fixes' ] },

	// Admin screens, notices, widgets, site health, opt-in.
	{ patterns: [ 'admin/class-widgets.php' ], chunks: [ 'admin', 'scan-results' ] },
	{ patterns: [ 'admin/site-health/**' ], chunks: [ 'admin', 'scan-results' ] },
	{ patterns: [ 'includes/classes/SystemInfo/**' ], chunks: [ 'admin', 'scan-results' ] },
	{ patterns: [ 'admin/opt-in/**', 'src/emailOptIn/**' ], chunks: [ 'admin' ] },
	{ patterns: [ 'admin/class-admin-notices.php', 'admin/class-admin-footer-text.php', 'admin/class-welcome-page.php', 'admin/class-plugin-row-meta.php', 'admin/class-plugin-action-links.php', 'admin/class-activation-redirect.php', 'admin/class-upgrade-promotion.php' ], chunks: [ 'admin' ] },
	{ patterns: [ 'includes/classes/class-admin-toolbar.php' ], chunks: [ 'admin', 'roles' ] },
	{ patterns: [ 'admin/js/**', 'admin/css/**' ], chunks: [ 'admin' ] },
	{ patterns: [ 'partials/welcome-page.php', 'partials/pro-callout.php' ], chunks: [ 'admin' ] },
	{ patterns: [ 'admin/class-enqueue-admin.php' ], chunks: [ 'admin', 'settings', 'editor', 'fixes', 'roles' ] },
	{ patterns: [ 'src/admin/index.js' ], chunks: [ 'admin', 'settings', 'editor', 'fixes' ] },
	{ patterns: [ 'src/admin/sass/**', 'src/admin/images/**' ], chunks: [ 'admin', 'settings', 'editor', 'fixes' ] },

	// Roles and permissions.
	{ patterns: [ 'includes/classes/Capabilities/**' ], chunks: [ 'roles', 'settings' ] },
	{ patterns: [ 'admin/AdminPage/PermissionsPage.php', 'partials/admin-page/permissions-page.php', 'admin/js/permissions.js', 'admin/css/permissions.css' ], chunks: [ 'roles', 'settings' ] },

	// Pro / connected services.
	{ patterns: [ 'includes/classes/MyDot/**', 'admin/AdminPage/ConnectedServicesPage.php' ], chunks: [ 'pro', 'admin', 'settings' ] },
];

/**
 * Convert a glob to an anchored regular expression. Supports `**`, `*` and `?`.
 *
 * @param {string} glob Glob pattern using forward slashes.
 * @return {RegExp} Anchored regular expression.
 */
function globToRegExp( glob ) {
	let source = '';
	for ( let i = 0; i < glob.length; i++ ) {
		const char = glob[ i ];
		if ( char === '*' ) {
			if ( glob[ i + 1 ] === '*' ) {
				if ( glob[ i + 2 ] === '/' ) {
					source += '(?:.*/)?';
					i += 2;
				} else {
					source += '.*';
					i += 1;
				}
			} else {
				source += '[^/]*';
			}
		} else if ( char === '?' ) {
			source += '[^/]';
		} else if ( '.+^${}()|[]\\'.includes( char ) ) {
			source += '\\' + char;
		} else {
			source += char;
		}
	}
	return new RegExp( `^${ source }$` );
}

const matchers = {
	all: ALL_PATTERNS.map( globToRegExp ),
	ignore: IGNORE_PATTERNS.map( globToRegExp ),
	rules: PATH_RULES.map( ( rule ) => ( {
		chunks: rule.chunks,
		patterns: rule.patterns.map( globToRegExp ),
	} ) ),
};

/**
 * Chunks that cover one changed repo-relative path.
 *
 * @param {string} file Repo-relative path with forward slashes.
 * @return {string[]} Chunk names; empty when the path is ignored.
 */
function chunksForFile( file ) {
	const normalised = file.replace( /\\/g, '/' ).replace( /^\.\//, '' );
	const specName = normalised.startsWith( 'tests/e2e/' )
		? normalised.slice( 'tests/e2e/'.length )
		: null;
	if ( specName && SPEC_TO_CHUNK.has( specName ) ) {
		return [ SPEC_TO_CHUNK.get( specName ) ];
	}

	if ( matchers.all.some( ( re ) => re.test( normalised ) ) ) {
		return [ ...ALL_CHUNKS ];
	}
	if ( matchers.ignore.some( ( re ) => re.test( normalised ) ) ) {
		return [];
	}
	for ( const rule of matchers.rules ) {
		if ( rule.patterns.some( ( re ) => re.test( normalised ) ) ) {
			return rule.chunks;
		}
	}
	// Fail safe: a path this map does not know about could affect anything.
	return [ ...ALL_CHUNKS ];
}

/**
 * Select chunks for a set of changed files.
 *
 * @param {string[]} files Repo-relative changed paths.
 * @return {{chunks: string[], ignored: string[], files: string[]}} Selection.
 */
function selectChunks( files ) {
	const selected = new Set();
	const ignored = [];
	for ( const file of files ) {
		const chunks = chunksForFile( file );
		if ( ! chunks.length ) {
			ignored.push( file );
			continue;
		}
		chunks.forEach( ( chunk ) => selected.add( chunk ) );
	}
	const chunks = ALL_CHUNKS.filter( ( chunk ) => selected.has( chunk ) );
	return {
		chunks,
		ignored,
		files: specFilesForChunks( chunks ),
	};
}

/**
 * Spec files for the given chunk names, in chunk order and deduplicated.
 *
 * @param {string[]} chunks Chunk names.
 * @return {string[]} Repo-relative spec paths.
 */
function specFilesForChunks( chunks ) {
	const files = [];
	const seen = new Set();
	for ( const chunk of ALL_CHUNKS ) {
		if ( ! chunks.includes( chunk ) ) {
			continue;
		}
		for ( const file of CHUNKS[ chunk ] ) {
			if ( ! seen.has( file ) ) {
				seen.add( file );
				files.push( `tests/e2e/${ file }` );
			}
		}
	}
	return files;
}

/**
 * Normalise a comma-separated chunk list or `all`.
 *
 * @param {string} value `all` or comma-separated chunk names.
 * @return {string[]} Chunk names.
 */
function parseChunkInput( value ) {
	const trimmed = String( value || '' ).trim();
	if ( ! trimmed || 'all' === trimmed ) {
		return [ ...ALL_CHUNKS ];
	}
	const requested = trimmed.split( ',' ).map( ( item ) => item.trim() ).filter( Boolean );
	const unknown = requested.filter( ( chunk ) => ! CHUNKS[ chunk ] );
	if ( unknown.length ) {
		throw new Error( `Unknown chunk(s): ${ unknown.join( ', ' ) }. Valid chunks: ${ ALL_CHUNKS.join( ', ' ) }.` );
	}
	return ALL_CHUNKS.filter( ( chunk ) => requested.includes( chunk ) );
}

/**
 * Changed files between a base and head ref.
 *
 * @param {string} base Base ref.
 * @param {string} head Head ref.
 * @return {string[]} Repo-relative paths.
 */
function changedFilesFromGit( base, head ) {
	const output = execFileSync(
		'git',
		[ 'diff', '--name-only', `${ base }...${ head }` ],
		{ cwd: REPO_ROOT, encoding: 'utf8' }
	);
	return output.split( '\n' ).map( ( line ) => line.trim() ).filter( Boolean );
}

/**
 * Missing spec files in the chunk map, for `--check` / `--list`.
 *
 * @return {string[]} Unassigned spec filenames.
 */
function unassignedSpecs() {
	const dir = path.join( REPO_ROOT, 'tests', 'e2e' );
	return fs.readdirSync( dir )
		.filter( ( file ) => file.endsWith( '.spec.js' ) && ! SPEC_TO_CHUNK.has( file ) )
		.sort();
}

/**
 * Convert a selected chunk list to the workflow's chunk label.
 *
 * @param {string[]} chunks Selected chunks.
 * @return {string} `all`, comma-separated chunk names, or empty.
 */
function chunkLabel( chunks ) {
	if ( ! chunks.length ) {
		return '';
	}
	if ( chunks.length === ALL_CHUNKS.length ) {
		return 'all';
	}
	return chunks.join( ',' );
}

/**
 * Parse CLI arguments.
 *
 * @param {string[]} argv Arguments after the script name.
 * @return {Object} Parsed options.
 */
function parseArgs( argv ) {
	const options = {
		base: null,
		head: 'HEAD',
		changedFiles: [],
		fileLists: [],
		chunkInput: null,
		json: false,
		list: false,
		check: false,
		githubOutput: null,
	};
	for ( let i = 0; i < argv.length; i++ ) {
		const arg = argv[ i ];
		const next = () => {
			if ( i + 1 >= argv.length ) {
				throw new Error( `${ arg } needs a value.` );
			}
			return argv[ ++i ];
		};
		if ( '--list' === arg ) {
			options.list = true;
		} else if ( '--check' === arg ) {
			options.check = true;
		} else if ( '--json' === arg ) {
			options.json = true;
		} else if ( '--base' === arg ) {
			options.base = next();
		} else if ( '--head' === arg ) {
			options.head = next();
		} else if ( '--changed-file' === arg ) {
			options.changedFiles.push( next() );
		} else if ( '--changed-file-list' === arg ) {
			options.fileLists.push( next() );
		} else if ( '--chunks' === arg ) {
			options.chunkInput = next();
		} else if ( '--github-output' === arg ) {
			options.githubOutput = next();
		} else {
			throw new Error( `Unknown argument: ${ arg }` );
		}
	}
	return options;
}

/**
 * Run the CLI.
 */
function main() {
	const options = parseArgs( process.argv.slice( 2 ) );

	if ( options.check ) {
		const missing = unassignedSpecs();
		if ( missing.length ) {
			throw new Error( `Spec files not assigned to a chunk: ${ missing.join( ', ' ) }` );
		}
		if ( ! options.list && ! options.changedFiles.length && ! options.fileLists.length && ! options.base && null === options.chunkInput ) {
			process.stdout.write( 'All specs are assigned to chunks.\n' );
			return;
		}
	}

	if ( options.list ) {
		const output = {};
		for ( const chunk of ALL_CHUNKS ) {
			output[ chunk ] = CHUNKS[ chunk ].map( ( file ) => `tests/e2e/${ file }` );
		}
		process.stdout.write( JSON.stringify( output, null, 2 ) + '\n' );
		return;
	}

	let changedFiles = [ ...options.changedFiles ];
	for ( const listFile of options.fileLists ) {
		changedFiles.push(
			...fs.readFileSync( listFile, 'utf8' ).split( '\n' ).map( ( line ) => line.trim() ).filter( Boolean )
		);
	}

	let chunks;
	let ignored = [];
	let files;
	if ( null !== options.chunkInput ) {
		chunks = parseChunkInput( options.chunkInput );
		files = specFilesForChunks( chunks );
	} else {
		if ( options.base ) {
			changedFiles.push( ...changedFilesFromGit( options.base, options.head ) );
		}
		changedFiles = Array.from( new Set( changedFiles ) );
		if ( ! changedFiles.length && ! options.base ) {
			throw new Error( 'No changed files: pass --chunks, --changed-file, --changed-file-list or --base.' );
		}
		const selection = selectChunks( changedFiles );
		chunks = selection.chunks;
		ignored = selection.ignored;
		files = selection.files;
	}

	const label = chunkLabel( chunks );
	const run = chunks.length > 0 ? 'true' : 'false';

	if ( options.githubOutput ) {
		fs.appendFileSync( options.githubOutput, `chunks=${ label }\nrun=${ run }\nchanged=${ changedFiles.length }\n` );
		fs.appendFileSync( options.githubOutput, `specs=${ files.join( ' ' ) }\n` );
	}

	if ( options.json ) {
		process.stdout.write( JSON.stringify( { chunks: label, run: run === 'true', specs: files, ignored }, null, 2 ) + '\n' );
		return;
	}

	if ( ! chunks.length ) {
		process.stdout.write( `No chunks selected (${ ignored.length } ignored file(s)).\n` );
		return;
	}
	process.stdout.write( `Chunks: ${ label }\n` );
	process.stdout.write( `${ files.length } spec file(s):\n` );
	for ( const file of files ) {
		process.stdout.write( `  ${ file }\n` );
	}
}

if ( require.main === module ) {
	try {
		main();
	} catch ( error ) {
		process.stderr.write( `${ error.message || error }\n` );
		process.exit( 1 );
	}
}

module.exports = {
	CHUNKS,
	ALL_CHUNKS,
	IGNORE_PATTERNS,
	ALL_PATTERNS,
	PATH_RULES,
	chunksForFile,
	selectChunks,
	specFilesForChunks,
	parseChunkInput,
	unassignedSpecs,
	globToRegExp,
	chunkLabel,
};
