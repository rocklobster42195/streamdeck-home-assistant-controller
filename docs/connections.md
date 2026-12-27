# Connections

[← Home Assistant Controller](../README.md)

Home Assistant, an MQTT broker, or both. You set each up once.

- [Connecting to Home Assistant](#connecting-to-home-assistant)
- [Connecting to your MQTT broker](#connecting-to-your-mqtt-broker)
- [Home Assistant or MQTT?](#home-assistant-or-mqtt)

## Connecting to Home Assistant

Set up once in **Connections** (in the settings window; the short panel shows the connection in one line).

- **Address:** a host (`192.168.1.20` means `http://192.168.1.20:8123`) or a URL with `http://` or `https://`. **Search the network** finds Home Assistant when it announces itself (zeroconf); over a VPN that usually fails, so type the address.
- **Token:** a long-lived access token. In Home Assistant, open your profile → **Security** → **Long-lived access tokens** → **Create token**, and paste it here. On Windows it is stored encrypted, readable only by your account on this PC; on another PC you enter it again.

HA-C reconnects on its own. A refused token shows as "Token refused"; HA-C then stops trying until you change the token or press **Connect**.

*How it works:* HA-C uses Home Assistant's WebSocket API (as HA's own frontend does): it follows every entity's state, reads the area, device, entity and label registries for the device list, and calls services. States are written with HA's own texts (`frontend/get_translations`) in Stream Deck's language.

## Connecting to your MQTT broker

All HA-C keys share one broker, set up in **Connections**. You only need it for devices that aren't in Home Assistant, or to talk to them directly.

- **Address:** a host (`192.168.1.10` means `mqtt://192.168.1.10:1883`) or a URL with `mqtt://`, `mqtts://` (TLS), `ws://` or `wss://`.
- **User name and password**, if your broker needs them. **Allow self-signed certificates** for TLS with your own certificate.

**Setting up a key by topic** (Topic by hand):

1. Find the **state topic**: **type** part of it ("lamp") to see every matching topic with its current value, **browse** all topics as a tree, or **listen**: press it, then switch the device by hand within 10 seconds; HA-C lists the topics that changed.
2. If HA-C recognises the device, it offers to **fill in the rest**: where commands go, the JSON field, the on/off values, the availability topic. Recognised: zigbee2mqtt, Tasmota, Shelly (Gen1 and Gen2+), ESPHome, topics ending in `/state`.
3. For JSON payloads, click the **field** that holds the state; HA-C shows the current value of each.
4. **Test:** "Switch once" switches the device and shows whether it confirmed, or what was sent and what came back.

Command topic, payload templates like `{"state":"{value}"}`, retain and QoS can be changed by hand under **Advanced**.

## Home Assistant or MQTT?

Both work for Switch, Value, Trigger, Multi-state and Slider; a key uses one of them (its **source**).

- **Home Assistant** is the simpler choice for everything HA knows: entities by room, HA's names, icons and state texts, ranges and modes come along, and scenes, scripts and automations run.
- **MQTT** talks to the device directly, without going through HA: useful for devices HA doesn't have, when HA is down, or for very fast feedback. Devices that announce themselves through **MQTT discovery** (zigbee2mqtt, Tasmota, ESPHome, AWTRIX and many others) are set up just as easily.
- *zigbee2mqtt and `/get`:* zigbee2mqtt only sends a device's state when it changes. When a Switch key appears, HA-C asks for the current state on `…/get` (only reading), so the key doesn't wait for the next change.
- *Availability:* a device that reports itself offline (its availability topic, or "unavailable" in HA) is shown dimmed with a red cloud. HA-C follows what the device's discovery says; if availability is switched off for it, there is nothing to follow.
