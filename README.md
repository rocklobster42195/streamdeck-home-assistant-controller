# Home Assistant Controller for Stream Deck

**Your smart home on your Stream Deck: it looks like Home Assistant, moves like the real thing, and works with MQTT too.**

[![Latest, beta included](https://img.shields.io/github/v/release/rocklobster42195/streamdeck-home-assistant-controller?include_prereleases&label=latest&color=005DA0)](https://github.com/rocklobster42195/streamdeck-home-assistant-controller/releases)
[![Ko-fi](https://img.shields.io/badge/support-Ko--fi-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/rocklobster42195)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<img src="docs/screenshots/deck.gif" width="824" alt="A Stream Deck + with the Home Assistant Controller: the front door locks, a blind opens and shows how far it is, the lamp turns blue, a window opens and its key turns red, a thermostat is turned up, a message about the washing machine arrives, a lamp is dimmed"/>

Pick a lamp, a blind or a sensor by its name or room. The key takes the name, icon, colour and state text from Home Assistant and stays up to date by itself. No YAML, no entity IDs to copy.

[Install](#install) · [Actions](#actions) · [Documentation](#documentation) · [Troubleshooting](#troubleshooting) · [Ideas and feedback](#ideas-and-feedback)

## What it does

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/colours.gif" width="336" alt="A lamp's key follows the lamp's colour, a window's key turns red when it opens"/><br/>
<b>Colours that mean something</b><br/>
A lamp's key has the colour the lamp shines in. Your templates and automations can colour any key. <a href="docs/settings.md#names-icons-and-colours">More</a>
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/blind.gif" width="392" alt="A blind's key and dial while it moves: both show how far it is"/><br/>
<b>Blinds you can watch</b><br/>
Key and dial show how far the blind is while it moves. Press to stop it, turn to any position. <a href="docs/actions.md#switch-key">More</a>
</td>
</tr>
<tr>
<td valign="top">
<img src="docs/screenshots/lamp-dial.gif" width="232" alt="A lamp's dial: turned darker, then held to set the colour temperature and the hue"/><br/>
<b>A whole lamp on one dial</b><br/>
Turn for brightness, push for on and off, hold for colour temperature, hue and effects. <a href="docs/actions.md#slider-dial-stream-deck--only">More</a>
</td>
<td valign="top">
<img src="docs/screenshots/message.gif" width="176" alt="A Message key: the washing machine is done, then the garage has been open for ten minutes"/><br/>
<b>Messages from your automations</b><br/>
"The washing machine is done" flashes on a key and stays until you press it. <a href="docs/actions.md#message-key">More</a>
</td>
</tr>
<tr>
<td valign="top">
<img src="docs/screenshots/choose.gif" width="176" alt="A Multi-state key: two short presses look at Comfort and Boost, holding the key selects Boost"/><br/>
<b>Look first, then choose</b><br/>
Short presses go through heating modes or fan speeds without switching anything, holding selects. <a href="docs/actions.md#multi-state-key">More</a>
</td>
<td valign="top">
<img src="docs/screenshots/night.gif" width="392" alt="Three keys going dark and bright again"/><br/>
<b>Dark at night</b><br/>
A switch in Home Assistant dims the plugin's keys and dials, by hand or from an automation. <a href="docs/deck-in-home-assistant.md#night-mode">More</a>
</td>
</tr>
</table>

And also:

- **Asks before it opens:** unlocking a door or opening a garage takes a second press.
- **Your deck starts automations:** press, double press, long press and turning, as events in Home Assistant.
- **Lamps in the colour of the music:** the [Cover Light](docs/actions.md#cover-light-key) key, together with one of the [music plugins](#part-of-a-family).
- **Effects across the dials:** one [Panorama](docs/panorama.md) behind all of them, in your lamp's colour.
- **MQTT as a second source:** zigbee2mqtt, Tasmota, Shelly, ESPHome, ioBroker or Node-RED, with or without Home Assistant.

*All pictures come from the plugin itself, running in a simulator with an invented home.*

## Install

You need Stream Deck 7.1 or newer on Windows 10 or later, and Home Assistant or an MQTT broker. The plugin should also run on macOS 12 or later, but that hasn't been tested yet: [tell me](https://github.com/rocklobster42195/streamdeck-home-assistant-controller/issues/new/choose) how it goes.

1. **Download** the `.streamDeckPlugin` file from the [latest release](https://github.com/rocklobster42195/streamdeck-home-assistant-controller/releases) and double-click it.
2. **Drag a Switch key** onto your Stream Deck, press **Set up …** and enter your Home Assistant address and a long-lived access token ([where to get it](docs/connections.md#connecting-to-home-assistant)). You do this once for all keys.
3. **Type a name or a room**, e.g. "living room", and click the device. Done.

Everything else is optional and waits behind **More settings …**.

**Status:** beta, in daily use on a Stream Deck +. In English and German.

## Actions

| Action | Kind | For |
|---|---|---|
| [Switch](docs/actions.md#switch-key) | key | lights, plugs, fans, locks, blinds: anything with on and off |
| [Value](docs/actions.md#value-key) | key | a temperature, power, humidity, a door, the weather: as text or a gauge |
| [Trigger](docs/actions.md#trigger-key) | key | a scene, script, button or automation; a fixed MQTT command |
| [Multi-state](docs/actions.md#multi-state-key) | key | choosing from a list: a fan's speeds, a heating mode, a blind's positions |
| [Slider](docs/actions.md#slider-dial-stream-deck--only) | dial | brightness, a thermostat's setpoint, a blind's position, a number |
| [Cover Light](docs/actions.md#cover-light-key) | key | lamps in the cover colour of the music that is playing |
| [Event](docs/actions.md#event-key-and-dial) | key, dial | starting your own automations |
| [Message](docs/actions.md#message-key) | key | messages from Home Assistant |

The Slider needs a Stream Deck with dials (Stream Deck +); everything else has a key. Cover Light, Event and Message need Home Assistant, the others also work with MQTT alone.

<img src="docs/screenshots/value.png" width="656" alt="Value keys: text with an icon, a half circle, the open ring, and a second value under the first"/>

<img src="docs/screenshots/slider-looks.png" width="800" alt="The five looks of the Slider dial: open ring, half circle, ring, pie and bar"/>

## Documentation

| Page | What is in it |
|---|---|
| [Actions](docs/actions.md) | every key and dial in detail, a second action on a long press |
| [Settings, names, icons and colours](docs/settings.md) | the short panel and the settings window, finding a device, colours from Home Assistant |
| [Connections](docs/connections.md) | Home Assistant, your MQTT broker, and which of the two to use |
| [Your Stream Deck in Home Assistant](docs/deck-in-home-assistant.md) | its devices and entities, night mode |
| [Panorama effects and the other plugins](docs/panorama.md) | one effect behind all dials, what the plugins share |
| [Development](docs/development.md) | building, testing and releasing |

## Troubleshooting

- **The key says "Set up …":** pick a device in its settings, or set up a connection first.
- **"Token refused":** create a new long-lived access token in Home Assistant and paste it in Connections.
- **An Event key shows an exclamation mark, or messages don't arrive:** the token's user has to be an administrator in Home Assistant (Settings → People → your user).
- **An entity isn't in the device list:** check that it isn't hidden or disabled in Home Assistant, and that it fits the action (a sensor won't show for the Switch key). Search by its entity ID to be sure.
- **"Access denied" (MQTT):** check user name and password; Mosquitto refuses anonymous logins by default.
- **The key stays on a question mark:** no known value has arrived yet. With MQTT, check the field and the on/off values; "Now: …" under the topic shows what arrived.
- **The key goes back after 3 seconds:** the device didn't confirm. With MQTT, check the command topic (zigbee2mqtt needs `…/set`).
- **The settings window stays empty:** close it and open it again; if it stays empty, restart Stream Deck.

## Planned

- **Night mode for the whole family:** once it has proven itself here, the same switch will also darken the keys of the [other plugins](docs/panorama.md#works-with-other-plugins-deckbus) on that Stream Deck.
- **More of the deck in Home Assistant:** the Panorama as a light.
- **Cover colour:** keys that take the colour of what is playing in Music Assistant as their "on" colour.

## Part of a family

Home Assistant Controller is one of a small family of Stream Deck plugins. They are built on the same open foundation, **[streamdeck-kit](https://github.com/rocklobster42195/streamdeck-kit)** (MIT, on npm), so they look and feel the same and share what is worth sharing.

| | Plugin | For | Status |
|---|---|---|---|
| ![Sonos Controller](https://img.shields.io/badge/%20%20%20-A5A5A5?style=flat-square) | [Sonos Controller](https://github.com/rocklobster42195/streamdeck-sonos-controller) | Sonos speakers | stable, on the [Elgato Marketplace](https://marketplace.elgato.com/product/sonos-controller-083f868f-c0b5-43bc-8db5-ba287254fce5) |
| ![Music Assistant Controller](https://img.shields.io/badge/%20%20%20-009FDF?style=flat-square) | [Music Assistant Controller](https://github.com/rocklobster42195/streamdeck-music-assistant-controller) | your Music Assistant server and its players | beta |
| ![System Audio Controller](https://img.shields.io/badge/%20%20%20-E14190?style=flat-square) | [System Audio Controller](https://github.com/rocklobster42195/streamdeck-system-audio-controller) | your computer's sound: volume, apps, microphone | beta |
| ![X-Air Controller](https://img.shields.io/badge/%20%20%20-00ACA8?style=flat-square) | [X-Air Controller](https://github.com/rocklobster42195/streamdeck-xair-controller) | Behringer X-Air and Midas mixers | alpha |
| ![Home Assistant Controller](https://img.shields.io/badge/%20%20%20-005DA0?style=flat-square) | **Home Assistant Controller** (this plugin) | your smart home, also over MQTT | beta |

What they have in common:

- **The same look and feel.** Keys and dials are drawn by the same kit: one symbol size, the same colours, errors always in the same place, and a settings window in one style with diagnostics, in English and German (Sonos Controller also in Spanish).
- **One Panorama across plugins.** Dials of different plugins in one row share an effect (particles, a picture, a webcam, …) as if they were one display.
- **They find each other.** Through [deckbus](docs/panorama.md#works-with-other-plugins-deckbus) the plugins share players and colours without any setup, on your computer only.
- **Reusable.** The kit is open, MIT licensed and on npm as [`@rocklobster42195/streamdeck-kit`](https://www.npmjs.com/package/@rocklobster42195/streamdeck-kit). If you build Stream Deck plugins yourself, take what helps.

## Looking for something simpler?

If you only use Home Assistant and want a lean, proven plugin, have a look at the [Home Assistant plugin by cgiesche](https://github.com/cgiesche/streamdeck-homeassistant): it has been around for years and does the basics very well.

## Ideas and feedback

Ideas from outside are very welcome: they show what I stopped seeing on my own deck. Please open an [issue](https://github.com/rocklobster42195/streamdeck-home-assistant-controller/issues/new/choose) with your idea or problem. Small fixes as pull requests are welcome too; for bigger things, please start with an issue. Code that every plugin could use (drawing, effects, the settings window) belongs in [streamdeck-kit](https://github.com/rocklobster42195/streamdeck-kit).

## Support

This plugin started as a tool for my own Stream Deck. It is free and MIT licensed, and everyone is welcome to use it. If you like it, a coffee and a beer are always welcome: **[ko-fi.com/rocklobster42195](https://ko-fi.com/rocklobster42195)**.

## Credits and licence

- Home Assistant: [home-assistant-js-websocket](https://github.com/home-assistant/home-assistant-js-websocket) (Apache 2.0); network search: [bonjour-service](https://github.com/onlxltd/bonjour-service) (MIT).
- MQTT: [MQTT.js](https://github.com/mqttjs/MQTT.js) (MIT); tests use [Aedes](https://github.com/moscajs/aedes) (MIT).
- Icons: [Material Design Icons](https://pictogrammers.com) (Apache 2.0).
- HA-C: MIT licence, © 2026 Boris Kemper.

> **Disclaimer:** This is an independent, community-made plugin. It is not affiliated with, endorsed by, or officially connected to Home Assistant, the Open Home Foundation or Elgato in any way. Home Assistant is a trademark of the Open Home Foundation.
