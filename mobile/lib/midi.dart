import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:flutter_midi_command/flutter_midi_command.dart';

/// Web MIDI for the studio. Neither WKWebView nor Android's WebView has it,
/// so bridge.dart defines `navigator.requestMIDIAccess` in the page and this
/// is its other end: the system's MIDI (CoreMIDI on iOS, android.media.midi
/// on Android) through flutter_midi_command.
///
/// Nothing starts until the page asks for MIDI (the `midiOpen` handler), so
/// an app session that never touches a MIDI engine or the FM-1 never opens
/// the MIDI system. From then on every device is kept connected, and the
/// page hears about each one coming and going.
///
/// Bluetooth is left out: pairing a BLE MIDI device needs its own screen
/// and its own permission, and the FM-1 is on USB.
class MidiBridge {
  MidiBridge(this._web);

  /// The page to talk to: null before the WebView exists and after it is gone.
  final InAppWebViewController? Function() _web;

  MidiCommand? _midi;
  StreamSubscription<MidiSetupChange>? _setup;
  StreamSubscription<MidiPacket>? _rx;
  bool _busy = false, _again = false;
  String _told = '';
  List<Map<String, Object>> _ports = const [];

  /// The page's `requestMIDIAccess`: the devices there are now.
  Future<List<Map<String, Object>>> open() async {
    if (_midi == null) {
      final m = MidiCommand();
      m.configureBleTransport(null);
      m.configureTransportPolicy(
        const MidiTransportPolicy(excludedTransports: {MidiTransport.ble}),
      );
      // Listening before the first list, so a device plugged in meanwhile is
      // not missed. A setup event says only that something changed.
      _setup = m.onMidiSetupChanged?.listen((_) => _refresh());
      _rx = m.onMidiPacketReceived?.listen(_received);
      _midi = m;
    }
    await _refresh(tell: false);
    _told = jsonEncode(_ports);
    return _ports;
  }

  /// Read the device list, connect what is new, and tell the page when the
  /// list is not the one it has. One at a time: connecting a device is itself
  /// a setup change, which asks for this again.
  Future<void> _refresh({bool tell = true}) async {
    if (_busy) {
      _again = true;
      return;
    }
    _busy = true;
    try {
      do {
        _again = false;
        final m = _midi;
        if (m == null) return;
        final ports = <Map<String, Object>>[];
        for (final d in await m.devices ?? const <MidiDevice>[]) {
          // Our own virtual port would be the studio talking to itself.
          if (d.type == MidiDeviceType.ownVirtual || d.type == MidiDeviceType.ble) continue;
          if (!d.connected) {
            try {
              await m.connectToDevice(d, awaitConnectionTimeout: const Duration(seconds: 5));
            } catch (e) {
              debugPrint('seqbaby midi: could not open ${d.name}: $e');
              continue;
            }
          }
          // The plugin names a port from the device's side: its input ports
          // take what we send (a Web MIDI output), its output ports are what
          // we hear (a Web MIDI input). A device that lists neither gets both.
          final none = d.inputPorts.isEmpty && d.outputPorts.isEmpty;
          ports.add({
            'id': d.id,
            'name': d.name,
            'input': none || d.outputPorts.isNotEmpty,
            'output': none || d.inputPorts.isNotEmpty,
          });
        }
        _ports = ports;
        debugPrint('seqbaby midi: ${ports.map((p) => p['name']).toList()}');
      } while (_again);
    } catch (e) {
      debugPrint('seqbaby midi: $e');
    } finally {
      _busy = false;
    }
    if (!tell) return;
    final now = jsonEncode(_ports);
    if (now == _told) return;
    _told = now;
    _run('window.__seqbabyMidi&&window.__seqbabyMidi.devices($now)');
  }

  /// One whole message from a device (the plugin has already split running
  /// status and put a SysEx back together).
  void _received(MidiPacket p) {
    _run('window.__seqbabyMidi&&window.__seqbabyMidi.rx(${jsonEncode(p.device.id)},[${p.data.join(',')}])');
  }

  /// A port's `send(data, timestamp)`. The page works out how far ahead the
  /// timestamp is and the wait happens here, because a timer in a page that
  /// is not on screen runs late and the engine's MIDI notes are scheduled
  /// ahead of the beat.
  void send(String id, List<dynamic> bytes, num delayMs) {
    final data = Uint8List.fromList([for (final b in bytes) (b as num).toInt() & 0xFF]);
    if (data.isEmpty) return;
    void go() {
      try {
        _midi?.sendData(data, deviceId: id);
      } catch (e) {
        debugPrint('seqbaby midi: send failed: $e');
      }
    }

    if (delayMs > 1) {
      Timer(Duration(microseconds: (delayMs * 1000).round()), go);
    } else {
      go();
    }
  }

  void _run(String js) {
    _web()?.evaluateJavascript(source: js);
  }

  void dispose() {
    _setup?.cancel();
    _rx?.cancel();
    _midi?.teardown();
    _midi = null;
  }
}
