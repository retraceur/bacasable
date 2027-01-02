/**
 * bacÀsable - Main entry point
 *
 * @module main
 * @since 1.0.0
 */

import { runCLI } from '@wp-playground/cli';
import { Command } from 'commander';
import path from 'path';
import { isGitHubCodespace, getCodeSpaceURL } from './github-codespaces.js';
import { downloadRetraceur } from './download.js';
import { isRetraceurDirectory } from './utils/is-retraceur-directory.js';
import { isPluginDirectory } from './utils/is-plugin-directory.js';
import { isThemeDirectory } from './utils/is-theme-directory.js';
import { isWpContentDirectory, hasDefaultTheme } from './utils/is-wp-content-directory.js';
import { output } from './output.js';
import { portFinder } from './port-finder.js';
import { DEFAULT_PHP_VERSION, DEFAULT_RETRACEUR_VERSION, DEFAULT_THEME } from './constants.js';
import { runPhpcs } from './phpcs.js';
import { runPhpunit } from './phpunit.js';
import {
	assertNoWordPressOrgResources,
	getBlueprintWarnings,
	loadBlueprint,
	mergeBlueprints,
	UnsupportedResourceError,
	type BlueprintDeclaration,
} from './blueprint.js';

export type Mode =
	| 'plugin'
	| 'theme'
	| 'wp-content'
	| 'retraceur'
	| 'index';

export interface BacAsableOptions {
	path: string;
	php?: string;
	port?: number;
	retraceur?: string;
	mode?: Mode;
	blueprint?: string;
}

export interface BacAsableServer {
	url: string;
	port: number;
}

/**
 * Detect the mode based on the project path and options.
 *
 * @since 1.0.0
 *
 * @param projectPath - The path to the project.
 * @param options - The options provided by the user.
 * @returns The detected mode.
 */
function inferMode( projectPath: string, options: BacAsableOptions ): Mode {
	// Forced mode via CLI option.
	if ( options.mode ) {
		return options.mode;
	}

	if ( isRetraceurDirectory( projectPath ) ) {
		return 'retraceur';
	}

	if ( isPluginDirectory( projectPath ) ) {
		return 'plugin';
	}

	if ( isThemeDirectory( projectPath ) ) {
		return 'theme';
	}

	if ( isWpContentDirectory( projectPath ) ) {
		return 'wp-content';
	}

	return 'index';
}

/**
 * Build the mounts for the Docker container based on the mode and paths.
 *
 * @since 1.0.0
 *
 * @param mode - The detected mode.
 * @param projectPath - The path to the project.
 * @param retraceurPath - The path to the Retraceur installation.
 * @returns An array of mount objects with hostPath and vfsPath.
 */
function buildMounts(
	mode: Mode,
	projectPath: string,
	retraceurPath: string
): Array<{ hostPath: string; vfsPath: string }> {
	const mounts = [
		// Retraceur is always mounted at the root.
		{
			hostPath: retraceurPath,
			vfsPath: '/wordpress',
		},
	];

	switch ( mode ) {
		case 'plugin':
			mounts.push( {
				hostPath: projectPath,
				vfsPath: `/wordpress/wp-content/plugins/${ path.basename( projectPath ) }`,
			} );
			break;

		case 'theme':
			mounts.push( {
				hostPath: projectPath,
				vfsPath: `/wordpress/wp-content/themes/${ path.basename( projectPath ) }`,
			} );
			break;

		case 'wp-content':
			mounts.push( {
				hostPath: projectPath,
				vfsPath: '/wordpress/wp-content',
			} );

			// The default theme must always be available, whatever the local themes directory contains.
			if ( ! hasDefaultTheme( projectPath ) ) {
				output?.log( `🎨 Mounting Retraceur's default theme "${ DEFAULT_THEME }"...` );
				mounts.push( {
					hostPath: path.join( retraceurPath, 'wp-content', 'themes', DEFAULT_THEME ),
					vfsPath: `/wordpress/wp-content/themes/${ DEFAULT_THEME }`,
				} );
			}
			break;

		case 'retraceur':
		case 'index':
			// Already mounted via retraceurPath
			break;
	}

	return mounts;
}

const MAIL_INTERCEPTOR = `<?php
					/**
					 * bacÀsable Mail Interceptor
					 * Intercepts all emails and writes them to wp-content/bacasable-emails.json.
					 */
					add_filter( 'wp_mail', function( array $args ): array {
						$log_file = WP_CONTENT_DIR . '/bacasable-emails.json';
						$emails   = file_exists( $log_file )
							? json_decode( file_get_contents( $log_file ), true ) ?? []
							: [];

						$emails[] = [
							'date'    => date( 'c' ),
							'to'      => $args['to'],
							'subject' => $args['subject'],
							'message' => $args['message'],
							'headers' => $args['headers'],
						];

						file_put_contents( $log_file, json_encode( $emails, JSON_PRETTY_PRINT ) );

						// Make sure the email is not sent to the actual recipient.
						return array_merge( $args, [ 'to' => '' ] );
					} );`;

/**
 * Start bacÀsable
 *
 * @since 1.0.0
 *
 * @param options - The options for starting bacÀsable.
 * @returns The server information including URL and port.
 */
export async function startBacasable( options: BacAsableOptions ): Promise<BacAsableServer> {
	const projectPath = path.resolve( options.path || process.cwd() );
	const mode = inferMode( projectPath, options );
	const port = options.port || await portFinder.getOpenPort();

	output?.log( `Starting bacÀsable...` );
	output?.log( `directory: ${ projectPath }` );
	output?.log( `mode: ${ mode }` );
	output?.log( `php: ${ options.php || DEFAULT_PHP_VERSION }` );
	output?.log( `retraceur: ${ options.retraceur || DEFAULT_RETRACEUR_VERSION }` );

	// Used to determine Retraceur path (local or downloaded).
	let retraceurPath: string;

	if ( mode === 'retraceur' ) {
		// Local Retraceur installation is used directly.
		output?.log( '✅ Using local Retraceur installation' );
		retraceurPath = projectPath;
	} else {
		// Download Retraceur if not already downloaded.
		retraceurPath = await downloadRetraceur( options.retraceur || DEFAULT_RETRACEUR_VERSION );
	}

	// Build the mounts.
	const mounts = buildMounts( mode, projectPath, retraceurPath );

	// Optional user Blueprint: no wordpress.org resources, merged with bacÀsable settings.
	let userBlueprint: BlueprintDeclaration | undefined;

	if ( options.blueprint ) {
		userBlueprint = await loadBlueprint( options.blueprint, process.cwd() );
		assertNoWordPressOrgResources( userBlueprint );
		getBlueprintWarnings( userBlueprint ).forEach( ( warning ) => output?.log( `⚠️  Blueprint: ${ warning }` ) );
		output?.log( `blueprint: ${ options.blueprint }` );
	}

	// Intercept `stdout` to replace WP trademark with "Retraceur" in the output.
	const originalWrite = process.stdout.write.bind( process.stdout );
	( process.stdout.write as any ) = ( chunk: any, ...args: any[] ) => {
		// Regex to match ANSI escape codes for color formatting.
		const ANSI = '(?:\\u001b\\[[0-9;]*m)*';

		if ( typeof chunk === 'string' ) {
			chunk = chunk
				.replace( /Running Blueprint \u001b\[2m100%\u001b\[0m/g, '' )
				.replace( /WordPress Playground CLI/g, 'bacÀsable CLI' )
				.replace( /WordPress is running/g, 'Retraceur is running' )
				.replace( /Ready! WordPress/g, 'Ready! Retraceur' )
				// Replace "WordPress" with "Retraceur" in the output, preserving ANSI color codes.
				.replace( new RegExp( `${ ANSI }WordPress${ ANSI }`, 'g' ), 'Retraceur' )
				// Replace "wordpress" in paths with "retraceur" in the output, preserving ANSI color codes.
				.replace( /→\u001b\[0m \/wordpress\n/g, '→\u001b[0m /retraceur\n' )
				.replace( /→\u001b\[0m \/wordpress\//g, '→\u001b[0m /retraceur/' );
		}
		return originalWrite( chunk, ...args );
	};

	const retraceurConstants = {
		WP_DEBUG: true,
		WP_SCRIPT_DEBUG: true,
		WP_DEBUG_LOG: false,
		WP_DEBUG_DISPLAY: true,
	};

	if ( mode === 'retraceur' || mode === 'wp-content') {
		retraceurConstants.WP_DEBUG_LOG = true;
		retraceurConstants.WP_DEBUG_DISPLAY = false;
	}

	const mailInterceptorStep = {
		step: 'writeFile',
		path: '/wordpress/wp-content/mu-plugins/bacasable-mail-interceptor.php',
		data: MAIL_INTERCEPTOR,
	};

	const blueprint = mergeBlueprints( userBlueprint, {
		constants: retraceurConstants,
		steps: [ mailInterceptorStep ],
		muPlugins: [ { filename: 'bacasable-mail-interceptor.php', content: MAIL_INTERCEPTOR } ],
	} );

	// Launch the CLI with the specified options.
	const server = await runCLI( {
		command: 'server',
		php: ( options.php || DEFAULT_PHP_VERSION ) as any,
		wordpressInstallMode: 'do-not-attempt-installing',
		'mount-before-install': mounts,
		port,
		blueprint,
	} );

	// Restore the original `stdout.write` function to avoid affecting other parts of the application.
	process.stdout.write = originalWrite;

	// Determine the URL (Codespaces or local).
	const url = isGitHubCodespace
		? getCodeSpaceURL( port )
		: server.serverUrl;

	return { url, port };
}

/**
 * CLI
 */
const program = new Command();

program
	.name( 'bacasable' )
	.description( 'Instantly start a Retraceur development environment' )
	.version( '1.0.0' );

program
	.command( 'start' )
	.description( 'Start a Retraceur development environment' )
	.option( '--path <path>', 'Path to the project', process.cwd() )
	.option( '--php <version>', 'PHP version (8.0, 8.1, 8.2, 8.3)', '8.3' )
	.option( '--port <port>', 'Port number', '8881' )
	.option( '--retraceur <version>', 'Retraceur version', 'latest' )
	.option(
		'--mode <mode>',
		'Mode (plugin|theme|wp-content|retraceur|index)'
	)
	.option( '--blueprint <path|url>', 'Blueprint (JSON file or URL) to run at startup' )
	.action( async ( options ) => {
		try {
			await startBacasable( {
				...options,
				port: parseInt( options.port ),
			} );
		} catch ( error ) {
			if ( error instanceof UnsupportedResourceError ) {
				console.error( error.message );
				process.exit( 1 );
			}

			throw error;
		}
	} );

program
	.command( 'phpcs' )
	.description( 'Run PHP_CodeSniffer in PHP Wasm (no local PHP required)' )
	.option( '--path <path>', 'Path to the project', process.cwd() )
	.option( '--php <version>', 'PHP version (8.0, 8.1, 8.2, 8.3)', '8.3' )
	.argument( '[args...]', 'Files and options passed to phpcs' )
	.allowUnknownOption()
	.action( async ( args: string[], options ) => {
		try {
			process.exit( await runPhpcs( { path: options.path, php: options.php, args } ) );
		} catch ( error ) {
			console.error( ( error as Error ).message );
			process.exit( 1 );
		}
	} );

program
	.command( 'phpunit' )
	.description( 'Run PHPUnit tests in PHP Wasm (no local PHP required)' )
	.option( '--path <path>', 'Path to the project (a Retraceur clone)', process.cwd() )
	.option( '--php <version>', 'PHP version (8.3, 8.4, 8.5)', '8.3' )
	.argument( '[args...]', 'Test files and options passed to PHPUnit' )
	.allowUnknownOption()
	.action( async ( args: string[], options ) => {
		try {
			process.exit( await runPhpunit( { path: options.path, php: options.php, args } ) );
		} catch ( error ) {
			console.error( ( error as Error ).message );
			process.exit( 1 );
		}
	} );

program.parse();
