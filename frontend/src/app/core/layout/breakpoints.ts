/**
 * Width (px) from which the shell shows the persistent sidebar instead of the drawer.
 * Must equal `$bp-desktop` in src/styles/_breakpoints.scss.
 */
export const DESKTOP_MIN_WIDTH = 1024;

export const DESKTOP_QUERY = `(min-width: ${DESKTOP_MIN_WIDTH}px)`;
