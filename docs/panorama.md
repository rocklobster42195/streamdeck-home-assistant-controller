# Panorama effects and the other plugins

[← Home Assistant Controller](../README.md)

Effects behind the dials, also across plugins.

- [Panorama effects behind the dials](#panorama-effects-behind-the-dials)
- [Works with other plugins (deckbus)](#works-with-other-plugins-deckbus)

## Panorama effects behind the dials

On a Stream Deck +, an effect (particles, matrix rain, Boing ball, Boing globe) can run behind the dials, across all four displays like one picture, also behind the dials of [Music Assistant Controller and X-Air Controller](#works-with-other-plugins-deckbus).

- **One effect per row:** in the settings window under **Panorama**, choose the effect; it applies to all dials of the deck at once, whichever plugin they belong to. **No effect** switches it off for the row.
- **Which dials take part:** a small map shows the deck's dials with their plugin and name, each with a tick. A dial without the tick shows no effect, but the effect runs on behind its neighbours without a break. To read a value at a glance, untick its dial.
- **Settings** (speed, density, colours) are set once for the row.
- **From Home Assistant** (section **Panorama from Home Assistant**): the effect takes the colour of the dial's own lamp, or of any entity (a lamp, a text helper with "#FF8800", "255,136,0" or "red", an attribute); speed and density can follow number entities, and an entity's value (e.g. power ÷ its maximum) can move the effect as music does. Values from Home Assistant win over the colours chosen in the Panorama section.

*How it works:* the plugins agree on the row's effect over deckbus (the latest choice wins); the plugin with the leftmost dial computes the effect and sends the others their part.

## Works with other plugins (deckbus)

HA-C is part of a family of Stream Deck plugins (Music Assistant Controller, Sonos Controller, X-Air Controller, System Audio Controller) that talk to each other through **deckbus**, a small local bus (see the [protocol](https://github.com/rocklobster42195/streamdeck-kit/blob/main/docs/deckbus-protocol.md)).

- **Offers:** whether Home Assistant or the MQTT broker is reachable (`status`), where HA-C's keys and dials are (`actions`), the Panorama row it knows (`panorama-rows`), and its part of a shared Panorama.
- **Uses:** the Panorama of the other plugins' dials in the same row: one effect across all of them, with colours and levels from each. The players and their cover colours, for [Cover Light](actions.md#cover-light-key) and the Cover colour sensor.
- **Only with your permission:** ticking or unticking a dial of another plugin in the Panorama map asks that plugin to change it.

HA-C works the same without other plugins.
