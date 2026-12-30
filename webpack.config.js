/* global __dirname, module */
const webpack = require( 'webpack' ); // to access built-in plugins
const path = require( 'path' );
const { CleanWebpackPlugin } = require( 'clean-webpack-plugin' );
const MiniCssExtractPlugin = require( 'mini-css-extract-plugin' );
const CssMinimizerPlugin = require( 'css-minimizer-webpack-plugin' );
const TerserPlugin = require( 'terser-webpack-plugin' );

module.exports = {
	mode: 'production', //development | production
	watch: false,
	entry: {
		admin: [
			'./src/admin/index.js',
			'./src/admin/sass/accessibility-checker-admin.scss',
		],
		editorApp: [
			'./src/editorApp/index.js',
		],
		sidebar: [
			'./src/sidebar/index.js',
			'./src/sidebar/sass/sidebar.scss',
		],
		issueModal: [
			'./src/issueModal/index.js',
			'./src/issueModal/sass/issue-modal.scss',
		],
		frontendHighlighterApp: [
			'./src/frontendHighlighterApp/index.js',
			'./src/frontendHighlighterApp/sass/app.scss',
		],
		pageScanner: [
			'./src/pageScanner/index.js',
		],
		emailOptIn: [
			'./src/emailOptIn/index.js',
			'./src/emailOptIn/sass/email-opt-in.scss',
		],
		frontendFixes: [
			'./src/frontendFixes/index.js',
		],
		srOnlyFormat: [
			'./src/srOnlyFormat/index.js',
			'./src/srOnlyFormat/sass/sr-only-format.scss',
		],
		accessibilityStatement: [
			'./src/accessibilityStatement/index.js',
			'./src/accessibilityStatement/sass/accessibility-statement.scss',
		],
		simplifiedSummaryBlock: [
			'./src/simplifiedSummaryBlock/index.js',
			'./src/simplifiedSummaryBlock/sass/simplified-summary-block.scss',
		],
		sharedComponents: {
			import: './src/sharedComponents/index.js',
			library: {
				name: 'edacSharedComponents',
				type: 'window',
			},
		},
	},
	optimization: {
		splitChunks: {
			cacheGroups: {
				specificScript: {
					test: /[\\/]src[\\/]frontendFixes[\\/]/,
					name: 'frontendFixes',
					chunks: 'all',
				},
			},
		},
		minimizer: [
			new TerserPlugin( {
				parallel: true,
				terserOptions: {
					mangle: {
						reserved: [ '__', '_n', '_x', '_nx' ], // Prevent webpack from using these translation function names and mangling them in the source.
					},
					keep_fnames: /(__|_n|_x|_nx)$/,
					format: {
						// Keep `translators:` comments in the built bundles.
						comments: /translators:/i,
					},
				},
			} ),
			new CssMinimizerPlugin(),
		],
	},
	output: {
		filename: '[name].bundle.js',
		path: path.resolve( __dirname, 'build' ),
		chunkFilename: 'chunks/[name].[chunkhash].js', // Store split bundles in 'chunks' directory
	},

	module: {
		rules: [
			{
				test: /\.(js|jsx)$/,
				exclude: /node_modules/,
				use: [ 'babel-loader' ],
			},
			{
				test: /\.(s(a|c)ss)$/,
				use: [
					MiniCssExtractPlugin.loader,
					'css-loader',
					'sass-loader',
				],
			},
			// test for just css files so that they are extracted from css in js.
			{
				test: /\.css$/i,
				use: [ MiniCssExtractPlugin.loader, 'css-loader' ],
			},
			// SVG loader: import as React component
			{
				test: /\.svg$/,
				issuer: /\.[jt]sx?$/,
				use: [ '@svgr/webpack' ],
			},
			// loader for images (required if css references image files)
			{
				test: /\.(png|jpg|gif)$/,
				type: 'asset/resource',
				generator: {
					filename: './img/[name][ext]',
				},
			},
		],
	},
	plugins: [
		new webpack.ProgressPlugin(),
		new CleanWebpackPlugin(),
		new MiniCssExtractPlugin( {
			filename: './css/[name].css',
		} ),
	],
	externals: {
		// Exclude WordPress core scripts and styles from the build.
		'@wordpress/i18n': [ 'wp', 'i18n' ],
		'@wordpress/blocks': [ 'wp', 'blocks' ],
		'@wordpress/plugins': [ 'wp', 'plugins' ],
		'@wordpress/editor': [ 'wp', 'editor' ],
		'@wordpress/edit-post': [ 'wp', 'editPost' ],
		'@wordpress/element': [ 'wp', 'element' ],
		'@wordpress/data': [ 'wp', 'data' ],
		'@wordpress/api-fetch': [ 'wp', 'apiFetch' ],
		'@wordpress/components': [ 'wp', 'components' ],
		'@wordpress/block-editor': [ 'wp', 'blockEditor' ],
		'@wordpress/rich-text': [ 'wp', 'richText' ],
		'@wordpress/html-entities': [ 'wp', 'htmlEntities' ],
		'@wordpress/code-editor': [ 'wp', 'codeEditor' ],
		'@wordpress/a11y': [ 'wp', 'a11y' ],
		'@wordpress/hooks': [ 'wp', 'hooks' ],
		// React ships with WordPress. The automatic JSX runtime configured in
		// .babelrc compiles JSX to `react/jsx-runtime` imports, which would
		// otherwise put a second copy of React in the bundle (and a copy that
		// predates the React 19 that WordPress loads).
		//
		// Every JSX entry must therefore run on a screen where the
		// react-jsx-runtime handle is already loaded. Core's wp-components,
		// wp-block-editor and wp-edit-post all depend on it, which covers the
		// admin and editor entries here; wp-element alone does not.
		react: [ 'React' ],
		'react/jsx-runtime': [ 'ReactJSXRuntime' ],
	},
};
