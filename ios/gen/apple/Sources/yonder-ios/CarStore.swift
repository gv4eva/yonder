// The pairing and the key of the Swift call, in the Keychain. The iPhone app (the car) and the Apple Watch app
// (docs/wiki/watch.md) use this file. Each device has its own Keychain, so the watch keeps its own key here.
import CryptoKit
import Foundation
import Security

// "After first unlock", so that the car can start a call while the iPhone is locked. "This device only", so that the
// key never leaves the device.
// On the iPhone, each item goes in the Keychain group <team>.com.vladartym.yonder.shared, which the entitlements of the
// app, YonderShare and YonderNotify all name. On a device, the extensions could not read the default group of the app.
// The simulator does not check the groups, so only a device shows this. The watch has no such group.
enum CarStore {
  private static let service = "com.vladartym.yonder.car"

  static func pairing() -> CarPairing? {
    read("pairing").flatMap { try? JSONDecoder().decode(CarPairing.self, from: $0) }
  }

  static func save(_ pairing: CarPairing) {
    if let data = try? JSONEncoder().encode(pairing) { write("pairing", data) }
  }

  // The key of the car call. It is made the first time.
  static func key() -> P256.KeyAgreement.PrivateKey {
    if let raw = read("key"), let key = try? P256.KeyAgreement.PrivateKey(rawRepresentation: raw) { return key }
    let key = P256.KeyAgreement.PrivateKey()
    write("key", key.rawRepresentation)
    return key
  }

  // The AES key that seals each push to this phone (bridge/push.ts). It is made the first time. The notification
  // extension (YonderNotify/NotificationService.swift) reads it to open a push.
  static func pushKey() -> Data {
    if let raw = read("push"), raw.count == 32 { return raw }
    let raw = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
    write("push", raw)
    return raw
  }

  #if os(iOS)
  private static let group = shared()
  #else
  private static let group: String? = nil
  #endif

  // "<team>.com.vladartym.yonder.shared". Swift has no build setting for the team, so it comes from the group of an item
  // of this process. nil keeps the default group.
  private static func shared() -> String? {
    if find("probe", nil) == nil { add("probe", Data([1]), nil) }
    var item: CFTypeRef?
    var q = query("probe", nil)
    q[kSecReturnAttributes] = true
    guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess,
          let found = (item as? [String: Any])?[kSecAttrAccessGroup as String] as? String,
          let team = found.split(separator: ".").first else { return nil }
    return "\(team).com.vladartym.yonder.shared"
  }

  // An item that an older app kept in the default group moves to the shared group the first time the app reads it,
  // with the same value, so the car key that the Mac knows stays the same.
  private static func read(_ name: String) -> Data? {
    if let group, let data = find(name, group) { return data }
    guard let data = find(name, nil) else { return nil }
    if group != nil { write(name, data) }
    return data
  }

  // The delete has no group, so it also removes a copy in another group. If the shared group fails, the item goes in the
  // default group, as before.
  private static func write(_ name: String, _ data: Data) {
    SecItemDelete(query(name, nil) as CFDictionary)
    if group == nil || add(name, data, group) != errSecSuccess { add(name, data, nil) }
  }

  private static func query(_ name: String, _ group: String?) -> [CFString: Any] {
    var q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: name]
    if let group { q[kSecAttrAccessGroup] = group }
    return q
  }

  private static func find(_ name: String, _ group: String?) -> Data? {
    var item: CFTypeRef?
    var q = query(name, group)
    q[kSecReturnData] = true
    return SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess ? item as? Data : nil
  }

  @discardableResult
  private static func add(_ name: String, _ data: Data, _ group: String?) -> OSStatus {
    var q = query(name, group)
    q[kSecValueData] = data
    q[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    return SecItemAdd(q as CFDictionary, nil)
  }
}
