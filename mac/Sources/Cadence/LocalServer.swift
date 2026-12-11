import Foundation

/// Lance le serveur Cadence (Node 22) fourni dans l'app, pour travailler sur ce Mac, sans rien installer (Node.js est fourni dans l'app).
final class LocalServer {
    static var dataDir: URL {
        let u = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Cadence")
        try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
        return u
    }
    private var process: Process?
    private var port = 0

    struct Failure: LocalizedError { let errorDescription: String? }

    static func findNode() -> URL? {
        // Node.js fourni dans l'application : rien à installer
        if let bundled = Bundle.main.resourceURL?.appendingPathComponent("node/node"), FileManager.default.isExecutableFile(atPath: bundled.path) { return bundled }
        var candidates = ["/opt/homebrew/opt/node@22/bin/node", "/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"]
        if let home = ProcessInfo.processInfo.environment["HOME"] {
            let nvm = URL(fileURLWithPath: home).appendingPathComponent(".nvm/versions/node")
            if let vs = try? FileManager.default.contentsOfDirectory(atPath: nvm.path) {
                candidates += vs.sorted().reversed().map { nvm.appendingPathComponent($0).appendingPathComponent("bin/node").path }
            }
        }
        return candidates.first { FileManager.default.isExecutableFile(atPath: $0) }.map { URL(fileURLWithPath: $0) }
    }

    static var serverDir: URL? {
        if let env = ProcessInfo.processInfo.environment["CADENCE_SERVER_DIR"] { return URL(fileURLWithPath: env) }
        return Bundle.main.resourceURL?.appendingPathComponent("server")
    }

    func start(port: Int, shareOnNetwork: Bool) throws {
        if let p = process, p.isRunning, self.port == port { return }
        stop()
        guard let node = Self.findNode() else { throw Failure(errorDescription: "Node.js 22 introuvable. Utilisez un serveur distant, ou installez Node.js 22 (nodejs.org).") }
        guard let dir = Self.serverDir, FileManager.default.fileExists(atPath: dir.appendingPathComponent("src/index.js").path) else {
            throw Failure(errorDescription: "Le serveur Cadence n'est pas dans l'application.")
        }
        let p = Process()
        p.executableURL = node
        p.arguments = ["--disable-warning=ExperimentalWarning", dir.appendingPathComponent("src/index.js").path]
        p.currentDirectoryURL = Self.dataDir
        var env = ProcessInfo.processInfo.environment
        env["CADENCE_DATA"] = Self.dataDir.path
        env["CADENCE_PORT"] = String(port)
        env["CADENCE_HOST"] = shareOnNetwork ? "0.0.0.0" : "127.0.0.1"
        env["CADENCE_INSECURE"] = shareOnNetwork ? "0" : "1"   // en clair seulement tant qu'il n'écoute que sur ce Mac
        p.environment = env
        let log = Self.dataDir.appendingPathComponent("cadence.log")
        if !FileManager.default.fileExists(atPath: log.path) { FileManager.default.createFile(atPath: log.path, contents: nil) }
        if let h = try? FileHandle(forWritingTo: log) { h.seekToEndOfFile(); p.standardOutput = h; p.standardError = h }
        try p.run()
        process = p; self.port = port
    }

    func stop() {
        process?.terminate()
        process = nil
    }

    func isUp(port: Int, https: Bool) async -> Bool {
        guard let url = URL(string: "\(https ? "https" : "http")://127.0.0.1:\(port)/api/health") else { return false }
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 1
        let session = URLSession(configuration: cfg, delegate: AcceptLoopback(), delegateQueue: nil)
        return ((try? await session.data(from: url).1 as? HTTPURLResponse)?.statusCode) == 200
    }
}

/// Test de disponibilité seulement : le certificat de CETTE machine est accepté pour vérifier que le serveur répond.
private final class AcceptLoopback: NSObject, URLSessionDelegate {
    func urlSession(_ s: URLSession, didReceive c: URLAuthenticationChallenge, completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        if c.protectionSpace.host == "127.0.0.1", let t = c.protectionSpace.serverTrust { completionHandler(.useCredential, URLCredential(trust: t)) }
        else { completionHandler(.performDefaultHandling, nil) }
    }
}
