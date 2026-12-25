import SafariServices
import os.log

class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        guard let item = context.inputItems.first as? NSExtensionItem else {
            context.completeRequest(returningItems: nil, completionHandler: nil)
            return
        }

        let message = item.userInfo?[SFExtensionMessageKey]
        os_log(.default, "Received message from Safari Web Extension: %@", String(describing: message))

        let response = NSExtensionItem()
        response.userInfo = [
            SFExtensionMessageKey: [
                "status": "success",
                "platform": "apple-safari",
                "timestamp": Date().timeIntervalSince1970
            ]
        ]

        context.completeRequest(returningItems: [response], completionHandler: nil)
    }
}
