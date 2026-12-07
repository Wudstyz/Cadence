import SwiftUI

@main
struct CadenceApp: App {
    @StateObject private var model = AppModel()

    var body: some Scene {
        WindowGroup("Cadence") {
            RootView(model: model)
                .frame(minWidth: 820, minHeight: 600)
                .onAppear { if !model.showSettings { model.start() } }
        }
        .commands {
            CommandGroup(replacing: .newItem) {}
            CommandMenu("Serveur") {
                Button("Réglages du serveur…") { model.showSettings = true }.keyboardShortcut(",", modifiers: .command)
                Button("Recharger") { model.reload() }.keyboardShortcut("r", modifiers: .command)
                Divider()
                Button("Ouvrir dans le navigateur") { model.openInBrowser() }
                Button("Dossier des données") { model.openDataFolder() }
            }
        }
    }
}

struct RootView: View {
    @ObservedObject var model: AppModel
    var body: some View {
        ZStack {
            CadenceWebView(model: model)
            if let s = model.status {
                VStack(spacing: 14) {
                    if s == "Connexion…" { ProgressView() }
                    Text(s).multilineTextAlignment(.center).foregroundStyle(.secondary)
                    if s != "Connexion…" { Button("Réglages du serveur…") { model.showSettings = true } }
                }
                .padding(28)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
            }
        }
        .sheet(isPresented: $model.showSettings) { SettingsView(model: model) }
    }
}

struct SettingsView: View {
    @ObservedObject var model: AppModel
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Où est le serveur Cadence ?").font(.title2.bold())
            Picker("", selection: $model.mode) {
                Text("Sur ce Mac").tag("local")
                Text("Un autre serveur (réseau, VPN)").tag("remote")
            }.pickerStyle(.radioGroup).labelsHidden()

            if model.mode == "local" {
                Text("L'application lance elle-même le serveur (Node 22 requis). Les données sont dans ~/Library/Application Support/Cadence.")
                    .font(.callout).foregroundStyle(.secondary)
                HStack { Text("Port"); TextField("", value: $model.localPort, format: .number.grouping(.never)).frame(width: 80) }
                Toggle("Ouvrir ce serveur au réseau local (HTTPS) pour les autres postes", isOn: $model.shareOnNetwork)
            } else {
                Text("Adresse du serveur, par exemple https://regie.local:8443 ou l'adresse VPN. Le HTTPS est obligatoire.")
                    .font(.callout).foregroundStyle(.secondary)
                TextField("https://…", text: $model.remoteURL).textFieldStyle(.roundedBorder)
            }
            HStack {
                Spacer()
                if UserDefaults.standard.bool(forKey: "configured") { Button("Fermer") { model.showSettings = false } }
                Button("Connecter") { model.apply() }
                    .keyboardShortcut(.defaultAction)
                    .disabled(model.mode == "remote" && model.url == nil)
            }
        }
        .padding(24).frame(width: 520)
    }
}
