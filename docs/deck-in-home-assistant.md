# Your Stream Deck in Home Assistant

[← Home Assistant Controller](../README.md)

What Home Assistant learns from your Stream Deck, and what it can do with it.

- [The devices and entities](#the-devices-and-entities)
- [Night mode](#night-mode)

## The devices and entities

Switch on **Show Stream Deck in Home Assistant** in Connections (it is off by default). With an MQTT broker that Home Assistant uses too, you get these devices and entities:

| Device | Entity | For |
|---|---|---|
| HA-C on your PC | Cover colour (sensor) | the colour of what is playing, with player, title and artist as attributes |
| | Stream Deck (binary sensor) | whether Stream Deck is running |
| | Cover light (switch) | switches your Cover Light keys |
| Each Stream Deck | Night mode (switch) and its brightness (number) | see [Night mode](#night-mode) |
| | one event entity per [Event](actions.md#event-key-and-dial) key or dial | your automations |
| | a notify and an event entity, with a [Message](actions.md#message-key) key | sending messages, and learning that they were seen |

Without a broker there is only the sensor `sensor.ha_c_cover_color`; it is gone after Home Assistant restarts, until the colour changes. Switching the option off removes everything again.

## Night mode

<img src="screenshots/night.gif" width="496" alt="Three keys going dark and bright again"/>

With an MQTT broker and **Show Stream Deck in Home Assistant** in Connections, each Stream Deck has a switch **Night mode** and a number **Night mode brightness** (10–100 %). Switch it from an automation, or with a Switch key of HA-C on that switch.

- It makes HA-C's own keys and dials darker, new messages too. A plugin can't change the deck's own brightness, nor the keys of other plugins.
- It survives a restart. Switching **Show Stream Deck in Home Assistant** off ends it.

*How it works:* HA-C draws a dark layer over its pictures. Several Stream Decks each have their own night mode.
