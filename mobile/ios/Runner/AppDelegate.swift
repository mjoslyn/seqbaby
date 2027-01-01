import CoreAudioKit
import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    let bluetooth = FlutterMethodChannel(
      name: "seqbaby/bluetooth_midi",
      binaryMessenger: engineBridge.applicationRegistrar.messenger())
    bluetooth.setMethodCallHandler { [weak self] call, result in
      guard call.method == "show" else { return result(FlutterMethodNotImplemented) }
      result(self?.showBluetoothMidi() ?? false)
    }
  }

  /// Apple's own screen for Bluetooth MIDI: it asks for the permission, scans
  /// and connects. What is connected there is a CoreMIDI device, which
  /// lib/midi.dart lists and opens like a cable.
  private func showBluetoothMidi() -> Bool {
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
    guard var top = (windows.first { $0.isKeyWindow } ?? windows.first)?.rootViewController else { return false }
    while let next = top.presentedViewController { top = next }
    // A second tap while it is up.
    if let nav = top as? UINavigationController, nav.viewControllers.first is CABTMIDICentralViewController { return true }

    let devices = CABTMIDICentralViewController()
    devices.navigationItem.rightBarButtonItem = UIBarButtonItem(
      systemItem: .done,
      primaryAction: UIAction { [weak devices] _ in devices?.dismiss(animated: true) })
    let nav = UINavigationController(rootViewController: devices)
    nav.modalPresentationStyle = .formSheet
    top.present(nav, animated: true)
    return true
  }
}
