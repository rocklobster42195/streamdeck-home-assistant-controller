# Development

[← Home Assistant Controller](../README.md)

Building, testing and releasing the plugin.

- [Commands](#commands)
- [Releasing](#releasing)

## Commands

```
npm install
npm run check         # build, tests, lint, manifest check
npm run sim:switch    # Switch keys against an in-process broker with invented devices
npm run sim:value     # Value keys in both looks with colour ranges
npm run sim:keys      # Trigger (with confirmation) and Multi-state keys
npm run sim:ha        # keys against an invented Home Assistant, encrypted token and password
npm run sim:dial      # Slider dials: a lamp, a thermostat, a blind
npm run sim:bar       # the Slider's bar look
npm run sim:covers    # covers: open, stop, close
npm run sim:long      # a second action on a long press
npm run sim:asks      # asking before a lock or gate opens
npm run sim:colors    # colours from Home Assistant and MQTT
npm run sim:events    # Event, Message and the night mode
npm run sim:discovery # MQTT discovery: pick a device, the key and dial work
npm run pi:preview    # the settings pages in a browser, with invented data
npm run showcase      # record the pictures of this documentation (docs/screenshots)
npm run watch         # rebuild and restart the plugin in Stream Deck
```

HA-C is built on [`@rocklobster42195/streamdeck-kit`](https://github.com/rocklobster42195/streamdeck-kit), taken from npm.

Pictures of the settings: start `npm run pi:preview`, then `node tools/readme-settings.mjs`.

## Releasing

A GitHub release starts the Release workflow: it tests, builds, packs with `tools/pack.mjs` and attaches the plugin. `node tools/pack.mjs <tag>` makes the same file locally. The manifest in the repository has `Nodejs.Debug` on, for development; the packed plugin does not.
