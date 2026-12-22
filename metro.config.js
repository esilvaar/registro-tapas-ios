// Bundles the ONNX models and the ONNX Runtime WebAssembly as assets (they are sent to the reader WebView).
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('onnx', 'wasm');
// The PC tests and the browser harness are not part of the app.
// Only the folders of this project: node_modules packages also have build/ and test/ folders.
const escape = dir => path.join(__dirname, dir).replace(/[/\\.]/g, m => '\\' + m);
config.resolver.blockList = [new RegExp(`^${escape('test')}\\/.*`), new RegExp(`^${escape('build')}\\/.*`)];

module.exports = config;
