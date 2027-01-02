import fs from 'fs-extra';
import path from 'path';

import { DEFAULT_THEME } from '../constants.js';

/**
 * Checks if the given path is a Retraceur wp-content directory.
 *
 * @param projectPath The path to the project to check.
 * @returns A boolean value indicating whether the project is a Retraceur wp-content directory.
 */
export function isWpContentDirectory(projectPath: string): boolean {
	const muPluginsExists = fs.existsSync(path.join(projectPath, 'mu-plugins'));
	const pluginsExists = fs.existsSync(path.join(projectPath, 'plugins'));
	const themesExists = fs.existsSync(path.join(projectPath, 'themes'));
	if (muPluginsExists || pluginsExists || themesExists) {
		return true;
	}
	return false;
}

/**
 * Checks if the given wp-content directory provides its own copy of the default theme.
 *
 * The `style.css` file is checked rather than the folder: an empty mount point
 * can remain on the host after a previous run.
 *
 * @since 1.1.0
 *
 * @param projectPath - The path to the wp-content directory.
 * @returns A boolean value indicating whether the default theme is available locally.
 */
export function hasDefaultTheme( projectPath: string ): boolean {
	return fs.existsSync( path.join( projectPath, 'themes', DEFAULT_THEME, 'style.css' ) );
}
