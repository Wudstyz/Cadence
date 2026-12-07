import SwiftUI
import WebKit
import CryptoKit

struct CadenceWebView: NSViewRepresentable {
    @ObservedObject var model: AppModel

    func makeCoordinator() -> Coordinator { Coordinator(model) }

    func makeNSView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()          // la session reste ouverte entre deux lancements
        let w = WKWebView(frame: .zero, configuration: cfg)
        w.navigationDelegate = context.coordinator
        w.uiDelegate = context.coordinator
        w.allowsBackForwardNavigationGestures = false
        model.webView = w
        return w
    }

    func updateNSView(_ w: WKWebView, context: Context) {
        let c = context.coordinator
        guard c.lastToken != model.loadToken, let url = model.url else { return }
        c.lastToken = model.loadToken
        w.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
        let model: AppModel
        var lastToken = -1
        var retry: Task<Void, Never>?
        init(_ m: AppModel) { model = m }

        // ── confiance dans le certificat : empreinte mémorisée à la première connexion ──
        func webView(_ w: WKWebView, didReceive ch: URLAuthenticationChallenge,
                     completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
            guard ch.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust, let trust = ch.protectionSpace.serverTrust else {
                completionHandler(.performDefaultHandling, nil); return
            }
            if SecTrustEvaluateWithError(trust, nil) { completionHandler(.useCredential, URLCredential(trust: trust)); return }
            guard let leaf = (SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first else { completionHandler(.cancelAuthenticationChallenge, nil); return }
            let der = SecCertificateCopyData(leaf) as Data
            let fp = SHA256.hash(data: der).map { String(format: "%02X", $0) }.joined(separator: ":")
            let key = "pin:\(ch.protectionSpace.host):\(ch.protectionSpace.port)"
            let pinned = UserDefaults.standard.string(forKey: key)
            if pinned == fp { completionHandler(.useCredential, URLCredential(trust: trust)); return }

            let a = NSAlert()
            a.alertStyle = pinned == nil ? .informational : .critical
            a.messageText = pinned == nil ? "Première connexion à ce serveur" : "Le certificat du serveur a changé"
            a.informativeText = (pinned == nil
                ? "Ce serveur utilise un certificat auto-signé. Comparez cette empreinte avec celle du serveur avant de continuer :\n\n"
                : "Ce n'est normal qu'après un renouvellement du certificat (tous les ~2 ans) ou une réinstallation du serveur. Sinon, quelqu'un se fait peut-être passer pour lui.\n\nNouvelle empreinte :\n\n") + fp
            a.addButton(withTitle: pinned == nil ? "Faire confiance" : "Faire confiance au nouveau certificat")
            a.addButton(withTitle: "Annuler")
            if a.runModal() == .alertFirstButtonReturn {
                UserDefaults.standard.set(fp, forKey: key)
                completionHandler(.useCredential, URLCredential(trust: trust))
            } else { completionHandler(.cancelAuthenticationChallenge, nil) }
        }

        // ── états de chargement ──
        func webView(_ w: WKWebView, didFinish n: WKNavigation!) { retry?.cancel(); Task { @MainActor in model.status = nil } }
        func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { fail(e) }
        func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { fail(e) }
        private func fail(_ e: Error) {
            if (e as NSError).code == NSURLErrorCancelled { return }
            Task { @MainActor in model.status = "Serveur injoignable : \(e.localizedDescription)\nNouvel essai automatique…" }
            retry?.cancel()
            retry = Task { [model] in
                try? await Task.sleep(nanoseconds: 5_000_000_000)
                if !Task.isCancelled { await MainActor.run { model.loadToken += 1 } }
            }
        }

        // ── téléchargements (rapports CSV / PDF, journal) ──
        func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            let disp = (r.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition") ?? ""
            decisionHandler(disp.lowercased().hasPrefix("attachment") || !r.canShowMIMEType ? .download : .allow)
        }
        func webView(_ w: WKWebView, navigationResponse: WKNavigationResponse, didBecome d: WKDownload) { d.delegate = self }
        func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
            let p = NSSavePanel(); p.nameFieldStringValue = suggestedFilename
            completionHandler(p.runModal() == .OK ? p.url : nil)
        }

        // ── boîtes de dialogue de la page (confirm / prompt) ──
        func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) {
            let a = NSAlert(); a.messageText = m; a.runModal(); completionHandler()
        }
        func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            let a = NSAlert(); a.messageText = m; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Annuler")
            completionHandler(a.runModal() == .alertFirstButtonReturn)
        }
        func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt p: String, defaultText: String?, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
            let a = NSAlert(); a.messageText = p; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Annuler")
            let f = NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 260, height: 24)); f.stringValue = defaultText ?? ""
            a.accessoryView = f
            completionHandler(a.runModal() == .alertFirstButtonReturn ? f.stringValue : nil)
        }
    }
}
