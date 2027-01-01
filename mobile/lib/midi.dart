import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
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
/// Bluetooth is iOS's own: [showBluetooth] puts up Apple's Bluetooth MIDI
/// screen (AppDelegate.swift), and a device connected there is a CoreMIDI
/// device like any other, listed here as [MidiDeviceType.ble]. So the plugin's
/// own BLE transport stays off, on iOS as on Android, where nothing connects
/// one yet.
class MidiBridge {
  MidiBridge(this._web);

  /// The page to talk to: null before the WebView exists and after it is gone.
  final InAppWebViewController? Function() _web;

  static const _bluetooth = MethodChannel('seqbaby/bluetooth_midi');

  MidiCommand? _midi;

  /// The devices this has connected and that are still there, by id.
  final Map<String, MidiDevice> _open = {};
  StreamSubscription<MidiSetupChange>? _setup;
  StreamSubscription<MidiPacket>? _rx;
  bool _busy = false, _again = false;
  String _told = '';
  List<Map<String, Object>> _ports = const [];

  /// The system's Bluetooth MIDI screen (iOS). False when it could not open.
  Future<bool> showBluetooth() async {
    try {
      return await _bluetooth.invokeMethod<bool>('show') ?? false;
    } catch (e) {
      debugPrint('seqbaby midi: no Bluetooth screen: $e');
      return false;
    }
  }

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
        final found = await m.devices ?? const <MidiDevice>[];
        // A Bluetooth device switched off keeps its id, and the plugin goes on
        // calling it connected: let it go, or it is never opened again when it
        // comes back.
        final there = {for (final d in found) d.id};
        for (final id in _open.keys.toList()) {
          if (!there.contains(id)) m.disconnectDevice(_open.remove(id)!);
        }
        for (final d in found) {
          // Our own virtual port would be the studio talking to itself.
          if (d.type == MidiDeviceType.ownVirtual) continue;
          if (!d.connected) {
            try {
              await m.connectToDevice(d, awaitConnectionTimeout: const Duration(seconds: 5));
            } catch (e) {
              debugPrint('seqbaby midi: could not open ${d.name}: $e');
              continue;
            }
          }
          _open[d.id] = d;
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
    _open.clear();
  }
}
