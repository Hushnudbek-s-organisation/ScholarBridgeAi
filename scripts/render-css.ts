import { createRequire } from "node:module";

// The standalone markup test runs in Node without Next's CSS loader.
// Browser tests exercise the actual styles in a production build.
const loader = createRequire(import.meta.url);
loader.extensions[".css"] = module => { module.exports = {}; };
