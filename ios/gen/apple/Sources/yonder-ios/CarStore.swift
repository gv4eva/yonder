// The pairing and the key of the Swift call, in the Keychain. The iPhone app (the car) and the Apple Watch app
// (docs/watch.md) use this file. Each device has its own Keychain, so the watch keeps its own key here.
import CryptoKit
import Foundation
import Security

// "After first unlock", so that the car can start a call while the iPhone is locked. "This device only", so that the
// key never leaves the device.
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
  // extension (YonderNotify/NotificationService.swift) reads it, so it goes in the Keychain group that both entitlements
  // name. On a device, the extension could not read it in the default group of the app, which is the group of the
  // share extension too. The simulator does not check the groups, so only a device shows this.
  static func pushKey() -> Data {
    let group = shared()
    if let raw = read("push", group), raw.count == 32 { return raw }
    let raw = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
    write("push", raw, group)
    return raw
  }

  // "<team>.com.vladartym.yonder.shared". Swift has no build setting for the team, so it comes from the group of an item
  // of this app. nil keeps the default group.
  private static func shared() -> String? {
    if read("probe") == nil { write("probe", Data([1])) }
    var item: CFTypeRef?
    var q = query("probe")
    q[kSecReturnAttributes] = true
    guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess,
          let group = (item as? [String: Any])?[kSecAttrAccessGroup as String] as? String,
          let team = group.split(separator: ".").first else { return nil }
    return "\(team).com.vladartym.yonder.shared"
  }

  private static func query(_ name: String) -> [CFString: Any] {
    [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: name]
  }

  private static func read(_ name: String, _ group: String? = nil) -> Data? {
    var item: CFTypeRef?
    var q = query(name)
    q[kSecReturnData] = true
    if let group { q[kSecAttrAccessGroup] = group }
    return SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess ? item as? Data : nil
  }

  // The delete has no group, so it also removes a copy in another group.
  private static func write(_ name: String, _ data: Data, _ group: String? = nil) {
    SecItemDelete(query(name) as CFDictionary)
    var q = query(name)
    q[kSecValueData] = data
    if let group { q[kSecAttrAccessGroup] = group }
    q[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    SecItemAdd(q as CFDictionary, nil)
  }
}
