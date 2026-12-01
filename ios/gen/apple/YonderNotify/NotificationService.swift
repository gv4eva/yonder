// Opens the encrypted pushes of Yonder. The computer seals the title and the text with the push key of this phone
// (bridge/push.ts), so the relay and Apple carry only a fixed text and the sealed blob `e` (sealedPush in relay/main.ts).
// iOS runs this extension before it shows the push, and the extension puts the real title and text in.
// The key is the Keychain item of CarStore.pushKey() in the app: the same service and account, in the group
// <team>.com.vladartym.yonder.shared that both entitlements name.
import CryptoKit
import Foundation
import Security
import UserNotifications

final class NotificationService: UNNotificationServiceExtension {
  override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
    guard let content = request.content.mutableCopy() as? UNMutableNotificationContent else { return contentHandler(request.content) }
    // A push that does not open keeps the fixed text, which asks the user to open Yonder. The device log is out of
    // reach of the computer, so a short code tells why: (1) no push key in the Keychain, (2) the key does not open it.
    if let e = content.userInfo["e"] as? String, let sealed = Data(base64Encoded: e) {
      if let key = Self.key() {
        if let box = try? AES.GCM.SealedBox(combined: sealed),
           let plain = try? AES.GCM.open(box, using: SymmetricKey(data: key)),
           let text = (try? JSONSerialization.jsonObject(with: plain)) as? [String: String] {
          content.title = text["title"] ?? content.title
          content.body = text["body"] ?? content.body
          // The sound of a pack (seal in bridge/push.ts): a file that the app saved in Library/Sounds of its container
          // (save_sound in ios/src/lib.rs). iOS plays the default sound when the file is not there.
          if let sound = text["sound"] { content.sound = UNNotificationSound(named: UNNotificationSoundName(sound)) }
        } else {
          content.body += " (2)"
        }
      } else {
        content.body += " (1)"
      }
    }
    contentHandler(content)
  }

  // No group in the query: it searches each group of the entitlements, so it finds the key in the shared group.
  private static func key() -> Data? {
    let query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "com.vladartym.yonder.car", kSecAttrAccount: "push", kSecReturnData: true]
    var item: CFTypeRef?
    return SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess ? item as? Data : nil
  }
}
