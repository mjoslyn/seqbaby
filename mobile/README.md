# seqbaby mobile

The iOS and Android app. It is a shell around the studio: the web engine in
`public/js` runs unchanged in a WebView (`flutter_inappwebview`), and Flutter
supplies the native parts a browser tab can't.

| what | where |
|---|---|
| plays with the silent switch on (iOS playback audio session) | `lib/main.dart` |
| bounces and exports open the share sheet ("save to Files", AirDrop...) | `lib/bridge.dart` + `lib/native.dart` |
| the `share` button opens the share sheet as well as copying | same |
| screen stays awake while the transport runs | same (`playing` handler) |
| keeps playing in the background, with lock-screen / notification play-stop | `lib/transport_handler.dart` (audio_service), `UIBackgroundModes`, bridge lookahead |
| `?s=` / `?open=` / `?jam=` links open in the app | `app_links` + the manifest / entitlements |
| links off the site open in the system browser | `studio_page.dart` `_route` |
| Web MIDI: an FM-1 on USB as the controller, and the engine's MIDI out | `lib/midi.dart` (flutter_midi_command: CoreMIDI / android.media.midi) + the shim in `lib/bridge.dart` |
| Bluetooth MIDI on iOS: Apple's own screen to connect a device | `ios/Runner/AppDelegate.swift`, opened by the studio's `fm-1` and `bluetooth` buttons |
| Android back goes back in the page | `studio_page.dart` |

`lib/bridge.dart` is injected at document start and is the whole seam, so
nothing in `public/js` needs to know about the app, but for `fm1.js`, which
shows a `bluetooth` button where `window.seqbabyApp.bluetoothMidi` exists. The web side can detect it
by `navigator.userAgent.includes("SeqbabyApp")`.

## Run

```
flutter pub get
flutter run                                   # against https://www.playseqbaby.com
adb reverse tcp:3000 tcp:3000                 # Android: reach `npm run dev` on the host
flutter run --dart-define=SEQBABY_URL=http://localhost:3000/
```

Stay on `localhost` for a dev server. A LAN `http://` address isn't a secure
context, so AudioWorklet (most of the engines) won't load there.

Icons come from `../public/icons`: `dart run flutter_launcher_icons`.
Bundle id / application id: `com.playseqbaby.seqbaby`.

## Links into the app (before release)

Links only open the app once the site vouches for it. Two files go in
`public/.well-known/` once the signing details exist:

`apple-app-site-association` (no extension, served as `application/json`):
```json
{ "applinks": { "details": [ { "appIDs": ["<TEAM_ID>.com.playseqbaby.seqbaby"], "components": [ { "/": "/", "?": {} } ] } ] } }
```

`assetlinks.json`:
```json
[{ "relation": ["delegate_permission/common.handle_all_urls"],
   "target": { "namespace": "android_app", "package_name": "com.playseqbaby.seqbaby",
               "sha256_cert_fingerprints": ["<RELEASE_SHA256>"] } }]
```

Also enable Associated Domains for the app id in the Apple developer portal.
The entitlement is already in `ios/Runner/Runner.entitlements`.

## When a new build is needed

Not for a change to the site. The app holds no copy of it: every start loads
the live studio, and an app left open offers a reload when a newer deploy is
live (`app/updateNotice.ts` in the repo's root, so that too is the site's). A
build is needed only for a change in `mobile/` itself: `lib/`, the injected
`bridge.dart`, native code, permissions, the icon.

## Limits

- Needs the network. The engine is loaded from the site, not bundled.
- Web MIDI is the app's own (`lib/midi.dart`): neither WKWebView nor Android
  WebView has it, so the bridge defines `navigator.requestMIDIAccess` and
  Flutter answers it. USB, the system's other wired or virtual ports, and on
  iOS Bluetooth. Only what the studio uses is there (the port maps, statechange,
  `onmidimessage`, `send` with a timestamp); `test/mobileMidi.test.js` in the
  repo's root runs the shim. Not yet run on a phone. What to check with an
  FM-1 plugged in (USB-C, or a camera adapter on Lightning): the debug log
  prints the port names it found (`seqbaby midi: [...]`), and the studio
  takes a port whose name has `FM-1` in it. iOS names a port after the USB
  entity, so if the name printed is something else, that is the thing to fix.
- Bluetooth MIDI is iOS only. `AppDelegate.swift` shows
  `CABTMIDICentralViewController`, which asks for the permission, scans and
  connects; the device is then an ordinary CoreMIDI one. Android would need
  the plugin's BLE transport and a screen of our own. Not yet run on an
  iPhone. What to check with an FM-1 (firmware 0.4 or later): that the log's
  port name is `FM-1 XXXX` and not the entity's own name, `Bluetooth` (the
  plugin falls back to that when CoreMIDI gives no device UUID, and the studio
  would not know it for an FM-1); that switching the FM-1 off and on and
  connecting again works without restarting the app.
- Background playback is untested on devices. What to check: that it keeps
  playing with the screen locked (iOS and Android), that lock-screen play/stop
  work (also mid-jam), and that nothing drifts after a few minutes. If it
  drifts, raise `BACKGROUND_LOOKAHEAD` in `lib/bridge.dart`.
- Editing the song in the background isn't possible, so the wider background
  lookahead costs nothing. It goes back to normal as soon as the app is on
  screen again.
- iOS 14.5+ for AudioWorklet in WKWebView.
- Magic-link sign-in lands in the app only once the link files above are live.
  Until then, sign in with a password.
