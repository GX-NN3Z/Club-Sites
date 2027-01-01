/**
 * Standalone preflight CLI. It runs Astro's content sync, which invokes the
 * same content loader / SiteModel preflight used by `astro sync`, `astro check`
 * and `astro build`. There is no second content parser.
 */
import { sync } from 'astro';

await sync({ root: process.cwd() });
