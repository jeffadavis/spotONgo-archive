// Build for older Macs: OS X 10.11 El Capitan and later (Intel; Apple Silicon runs it through Rosetta).
// Electron 19 is the last version that runs on 10.11 and 10.12; everything else matches package.json.
const base = require('./package.json').build;
module.exports = Object.assign({}, base, {
  electronVersion: '19.1.9',
  artifactName: 'spotONgo-${version}-mac-10.11-and-later.${ext}',
  mac: Object.assign({}, base.mac, {target: ['zip'], identity: null})
});
