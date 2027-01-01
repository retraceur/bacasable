/**
 * bacÀsable - Blueprint support
 *
 * Loads a user Blueprint (local file or URL), refuses the resources hosted on wordpress.org
 * (Retraceur does not use them) and merges it with bacÀsable own settings.
 *
 * @module blueprint
 * @since 1.1.0
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

export type BlueprintDeclaration = Record<string, any>;

export class UnsupportedResourceError extends Error {
	constructor( where: string, kind: 'plugin' | 'theme' | 'core', detail?: string ) {
		super(
			`bacÀsable does not support wordpress.org ${ kind === 'core' ? 'core versions' : `${ kind }s` } (${ where }${ detail ? `: ${ detail }` : '' }).\n` +
			`Use a GitHub URL instead: { "resource": "url", "url": "https://github.com/..." }`
		);
		this.name = 'UnsupportedResourceError';
	}
}

const WPORG_RESOURCES: Record<string, 'plugin' | 'theme'> = {
	'wordpress.org/plugins': 'plugin',
	'wordpress.org/themes': 'theme',
};

/**
 * Whether a Blueprint v2 string reference points to a wordpress.org slug (`jetpack`, `akismet@6.4.3`)
 * rather than to a URL, a path or a git reference.
 */
function isWpOrgSlug( value: string ): boolean {
	return ! /^(https?:\/\/|\.{0,2}\/|git:)/i.test( value ) && ! value.includes( '://' );
}

/**
 * Read a Blueprint from a local path or an http(s) URL.
 *
 * @since 1.1.0
 *
 * @param source - Path or URL of the Blueprint.
 * @param cwd - Base directory used to resolve a relative path.
 * @returns The parsed Blueprint.
 */
export async function loadBlueprint( source: string, cwd: string = process.cwd() ): Promise<BlueprintDeclaration> {
	let raw: string;

	if ( /^https?:\/\//i.test( source ) ) {
		const response = await fetch( source );

		if ( ! response.ok ) {
			throw new Error( `Blueprint: HTTP ${ response.status } on ${ source }` );
		}

		raw = await response.text();
	} else {
		raw = readFileSync( path.resolve( cwd, source ), 'utf8' );
	}

	let blueprint: unknown;

	try {
		blueprint = JSON.parse( raw );
	} catch ( error ) {
		throw new Error( `Blueprint: invalid JSON in ${ source } (${ ( error as Error ).message })` );
	}

	if ( ! blueprint || typeof blueprint !== 'object' || Array.isArray( blueprint ) ) {
		throw new Error( `Blueprint: ${ source } must contain a JSON object.` );
	}

	return blueprint as BlueprintDeclaration;
}

export function isBlueprintV2( blueprint: BlueprintDeclaration ): boolean {
	return blueprint.version === 2;
}

/**
 * Throw if the Blueprint relies on wordpress.org resources.
 *
 * - v1: `{ "resource": "wordpress.org/plugins|themes" }` anywhere (steps, `plugins`), bare slugs in `plugins`.
 * - v2: bare slugs in `plugins` / `themes` (`"jetpack"`, `{ "source": "akismet@6.4.3" }`), `wordpressVersion`.
 *
 * @since 1.1.0
 *
 * @param blueprint - The Blueprint to check.
 */
export function assertNoWordPressOrgResources( blueprint: BlueprintDeclaration ): void {
	if ( isBlueprintV2( blueprint ) ) {
		( [ 'plugins', 'themes' ] as const ).forEach( ( key ) => {
			( blueprint[ key ] ?? [] ).forEach( ( entry: any, index: number ) => {
				const source = typeof entry === 'string' ? entry : entry?.source;

				if ( typeof source === 'string' && isWpOrgSlug( source ) ) {
					throw new UnsupportedResourceError( `${ key }[${ index }]`, key === 'plugins' ? 'plugin' : 'theme', source );
				}
			} );
		} );

		return;
	}

	// Blueprint v1: bare slugs in the `plugins` shorthand are wordpress.org plugins.
	( blueprint.plugins ?? [] ).forEach( ( entry: any, index: number ) => {
		if ( typeof entry === 'string' ) {
			throw new UnsupportedResourceError( `plugins[${ index }]`, 'plugin', entry );
		}
	} );

	const walk = ( node: any, where: string ): void => {
		if ( Array.isArray( node ) ) {
			node.forEach( ( item, index ) => walk( item, `${ where }[${ index }]` ) );
			return;
		}

		if ( ! node || typeof node !== 'object' ) {
			return;
		}

		if ( typeof node.resource === 'string' && WPORG_RESOURCES[ node.resource ] ) {
			throw new UnsupportedResourceError( where, WPORG_RESOURCES[ node.resource ], node.slug );
		}

		Object.entries( node ).forEach( ( [ key, value ] ) => walk( value, `${ where }.${ key }` ) );
	};

	walk( blueprint.steps ?? [], 'steps' );
	walk( blueprint.plugins ?? [], 'plugins' );
}

/**
 * Ignored settings are returned as warnings: Retraceur and PHP versions are driven by `--retraceur` / `--php`.
 *
 * @since 1.1.0
 *
 * @param blueprint - The Blueprint to check.
 * @returns A list of human readable warnings.
 */
export function getBlueprintWarnings( blueprint: BlueprintDeclaration ): string[] {
	const warnings: string[] = [];

	if ( isBlueprintV2( blueprint ) ) {
		if ( blueprint.wordpressVersion ) {
			warnings.push( '`wordpressVersion` is ignored: use `--retraceur=<version>`.' );
		}

		if ( blueprint.phpVersion ) {
			warnings.push( '`phpVersion` is ignored: use `--php=<version>`.' );
		}
	} else {
		if ( blueprint.preferredVersions?.wp ) {
			warnings.push( '`preferredVersions.wp` is ignored: use `--retraceur=<version>`.' );
		}

		if ( blueprint.preferredVersions?.php ) {
			warnings.push( '`preferredVersions.php` is ignored: use `--php=<version>`.' );
		}
	}

	return warnings;
}

/**
 * Merge a user Blueprint with bacÀsable own Blueprint.
 * bacÀsable steps / mu-plugins run first, user constants win over bacÀsable defaults.
 *
 * @since 1.1.0
 *
 * @param user - The user Blueprint (already validated).
 * @param own - bacÀsable settings: v1 `constants` and `steps`, or the equivalent v2 `constants` and `muPlugins`.
 * @returns The Blueprint to give to the Playground CLI.
 */
export function mergeBlueprints(
	user: BlueprintDeclaration | undefined,
	own: { constants: Record<string, boolean | string | number>; steps: any[]; muPlugins: any[] }
): BlueprintDeclaration {
	if ( ! user ) {
		return { constants: own.constants, steps: own.steps };
	}

	if ( isBlueprintV2( user ) ) {
		return {
			...user,
			constants: { ...own.constants, ...( user.constants ?? {} ) },
			muPlugins: [ ...own.muPlugins, ...( user.muPlugins ?? [] ) ],
		};
	}

	return {
		...user,
		constants: { ...own.constants, ...( user.constants ?? {} ) },
		steps: [ ...own.steps, ...( user.steps ?? [] ) ],
	};
}
