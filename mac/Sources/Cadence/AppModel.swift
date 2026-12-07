import SwiftUI
import WebKit

/// État de l'application : où est le serveur, et que montre la fenêtre.
@MainActor
final class AppModel: ObservableObject {
    @Published var showSettings = false
    @Published var status: String? = nil          // message de chargement / d'erreur par-dessus la page
    @Published var loadToken = 0                  // change à chaque (re)chargement demandé
    weak var webView: WKWebView?

    private let d = UserDefaults.standard
    @Published var mode: String { didSet { d.set(mode, forKey: "mode") } }              // "local" | "remote"
    @Published var remoteURL: String { didSet { d.set(remoteURL, forKey: "remoteURL") } }
    @Published var localPort: Int { didSet { d.set(localPort, forKey: "localPort") } }
    @Published var shareOnNetwork: Bool { didSet { d.set(shareOnNetwork, forKey: "shareOnNetwork") } }
    let server = LocalServer()

    init() {
        mode = d.string(forKey: "mode") ?? "local"
        remoteURL = d.string(forKey: "remoteURL") ?? "https://"
        localPort = d.object(forKey: "localPort") as? Int ?? 8443
        shareOnNetwork = d.bool(forKey: "shareOnNetwork")
        if !d.bool(forKey: "configured") { showSettings = true }
        // le serveur lancé par l'app s'arrête avec elle
        NotificationCenter.default.addObserver(forName: NSApplication.willTerminateNotification, object: nil, queue: .main) { [server] _ in server.stop() }
    }

    /// Adresse à afficher. Le clair (http) n'est admis que vers cette machine.
    var url: URL? {
        if mode == "local" { return URL(string: shareOnNetwork ? "https://127.0.0.1:\(localPort)" : "http://127.0.0.1:\(localPort)") }
        guard let u = URL(string: remoteURL.trimmingCharacters(in: .whitespaces)), let host = u.host else { return nil }
        if u.scheme == "http" && !["localhost", "127.0.0.1", "::1"].contains(host) { return nil }
        return u.scheme == "https" || u.scheme == "http" ? u : nil
    }

    func apply() {
        d.set(true, forKey: "configured")
        showSettings = false
        start()
    }

    func start() {
        status = "Connexion…"
        if mode == "local" {
            do { try server.start(port: localPort, shareOnNetwork: shareOnNetwork) }
            catch { status = error.localizedDescription; return }
            Task {
                for _ in 0..<40 {
                    if await server.isUp(port: localPort, https: shareOnNetwork) { break }
                    try? await Task.sleep(nanoseconds: 400_000_000)
                }
                loadToken += 1
            }
        } else {
            server.stop()
            guard url != nil else { status = "Adresse invalide (HTTPS obligatoire hors de ce Mac)."; return }
            loadToken += 1
        }
    }

    func reload() { start() }
    func openInBrowser() { if let u = url { NSWorkspace.shared.open(u) } }
    func openDataFolder() { NSWorkspace.shared.open(LocalServer.dataDir) }
}
