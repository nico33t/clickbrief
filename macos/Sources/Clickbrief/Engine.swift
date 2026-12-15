import AppKit
import ClickbriefCore
import SwiftUI

enum Shell {
    /// Runs a system tool and returns what it printed.
    static func read(_ tool: String, _ arguments: [String]) -> String {
        let p = Process(), out = Pipe(); p.executableURL = URL(fileURLWithPath: tool); p.arguments = arguments; p.standardOutput = out; p.standardError = FileHandle.nullDevice
        guard (try? p.run()) != nil else { return "" }
        let data = out.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit(); return String(decoding: data, as: UTF8.self)
    }
    /// Runs a tool and tells whether it worked, with what it said.
    static func run(_ tool: String, _ arguments: [String], path: String) -> (ok: Bool, words: String) {
        let p = Process(), out = Pipe(); p.executableURL = URL(fileURLWithPath: tool); p.arguments = arguments; p.standardOutput = out; p.standardError = out; p.standardInput = FileHandle.nullDevice
        p.currentDirectoryURL = FileManager.default.homeDirectoryForCurrentUser; p.environment = ProcessInfo.processInfo.environment.merging(["PATH": path]) { $1 }
        do { try p.run() } catch { return (false, error.localizedDescription) }
        let data = out.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit(); return (p.terminationStatus == 0, String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines))
    }
    static func claude(near node: URL) -> String? {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        return ["\(home)/.local/bin/claude", "\(home)/.claude/local/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude", node.deletingLastPathComponent().appending(path: "claude").path].first { FileManager.default.isExecutableFile(atPath: $0) }
    }
    /// Apps opened from the Finder do not see the terminal's PATH, so look where Node.js is usually installed.
    static func node() -> URL? {
        let home = FileManager.default.homeDirectoryForCurrentUser; let nvm = home.appending(path: ".nvm/versions/node")
        let versions = ((try? FileManager.default.contentsOfDirectory(atPath: nvm.path)) ?? []).sorted { $0.compare($1, options: .numeric) == .orderedDescending }
        let places = ["/opt/homebrew/bin/node", "/usr/local/bin/node", home.appending(path: ".volta/bin/node").path] + versions.map { nvm.appending(path: "\($0)/bin/node").path }
        return places.first { p in FileManager.default.isExecutableFile(atPath: p) && (Int(read(p, ["-p", "process.versions.node.split('.')[0]"]).trimmingCharacters(in: .whitespacesAndNewlines)) ?? 0) >= 20 }.map { URL(fileURLWithPath: $0) }
    }
}

/// Finds the previews running on this Mac.
actor Scanner {
    private var known: [Listener: RunningPreview?] = [:]
    private let web: URLSession = { let c = URLSessionConfiguration.ephemeral; c.timeoutIntervalForRequest = 2; c.timeoutIntervalForResource = 3; return URLSession(configuration: c) }()

    func scan() async -> [RunningPreview] {
        let now = Core.listeners(Shell.read("/usr/sbin/lsof", ["-nP", "-a", "-u", String(getuid()), "-iTCP", "-sTCP:LISTEN", "-Fpcn"]))
        known = known.filter { now.contains($0.key) }
        await withTaskGroup(of: (Listener, RunningPreview?).self) { group in
            for l in now where known[l] == nil { group.addTask { (l, await self.look(l)) } }
            // A server that is still starting gets another chance at the next round.
            for await (l, p) in group where p != nil { known[l] = p }
        }
        return now.compactMap { known[$0] ?? nil }
    }

    private nonisolated func look(_ l: Listener) async -> RunningPreview? {
        let address = "http://localhost:\(l.port)"; guard let url = URL(string: address) else { return nil }
        var ask = URLRequest(url: url); ask.setValue("text/html", forHTTPHeaderField: "Accept")
        guard let (data, response) = try? await web.data(for: ask), let http = response as? HTTPURLResponse, http.statusCode < 400, http.mimeType == "text/html" else { return nil }
        let html = String(decoding: data.prefix(400_000), as: UTF8.self); if Core.isOurs(html) { return nil }
        let cwd = Shell.read("/usr/sbin/lsof", ["-a", "-p", String(l.pid), "-d", "cwd", "-Fn"]).split(separator: "\n").first { $0.hasPrefix("n") }.map { URL(fileURLWithPath: String($0.dropFirst())) }
        var icon: Data?
        if let u = URL(string: Core.iconPath(html) ?? "/favicon.ico", relativeTo: response.url ?? url), u.host == "localhost", let (d, r) = try? await web.data(from: u), (r as? HTTPURLResponse)?.statusCode == 200, NSImage(data: d) != nil { icon = d }
        return RunningPreview(address: address, title: Core.title(html) ?? address, folder: cwd, icon: icon)
    }
}

@MainActor final class Model: ObservableObject {
    @Published var previews: [RunningPreview] = []
    @Published var looking = true
    @Published var chosen: RunningPreview?
    @Published var ready: Ready?
    @Published var comments: [Comment] = []
    @Published var tablet = false
    @Published var problem: String?
    @Published var connected = false
    @Published var connecting = false
    @Published var connectProblem: String?
    private let scanner = Scanner(); private var process: Process?; private var input: Pipe?; private var run = 0
    private let data = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appending(path: "Clickbrief")

    // ---- the connection with Claude Code
    private var engine: String? { Bundle.main.resourceURL?.appending(path: "engine/bin/clickbrief.js").path }
    private lazy var node = Shell.node()
    private func lookConnection() {
        guard let node, let engine, let d = try? Data(contentsOf: FileManager.default.homeDirectoryForCurrentUser.appending(path: ".claude.json")) else { connected = false; return }
        let now = Core.isConnected(d, node: node.path, engine: engine); if now != connected { connected = now }
    }
    /// Adds or removes Clickbrief through Claude Code's own command, so its settings file is never touched by hand.
    func connect(_ on: Bool) {
        connectProblem = nil; node = Shell.node()
        guard let node, let engine else { connectProblem = T.noNode; return }
        guard let claude = Shell.claude(near: node) else { connectProblem = T.noClaude; return }
        connecting = true; let path = [node.deletingLastPathComponent().path, (claude as NSString).deletingLastPathComponent, "/usr/bin", "/bin", "/usr/sbin", "/sbin"].joined(separator: ":")
        Task.detached {
            // An entry from an older place would stop the new one from being added.
            let removed = Shell.run(claude, ["mcp", "remove", "--scope", "user", "clickbrief"], path: path)
            let r = on ? Shell.run(claude, ["mcp", "add", "--scope", "user", "clickbrief", "--", node.path, engine, "mcp"], path: path) : removed
            await MainActor.run { self.connecting = false; if !r.ok { self.connectProblem = r.words.isEmpty ? T.notConnected : r.words }; self.lookConnection() }
        }
    }
    func copySettings() { guard let node, let engine else { return }; NSPasteboard.general.clearContents(); NSPasteboard.general.setString(Core.settings(node: node.path, engine: engine), forType: .string) }

    func watch() async {
        lookConnection()
        while !Task.isCancelled {
            if chosen == nil { let found = Core.sorted(await scanner.scan(), recent: recent); if found != previews { previews = found }; looking = false } else { readComments() }
            lookConnection()
            try? await Task.sleep(for: .seconds(chosen == nil ? 3 : 1))
        }
    }

    private var recent: [String] { get { UserDefaults.standard.stringArray(forKey: "recent") ?? [] } set { UserDefaults.standard.set(Array(newValue.prefix(30)), forKey: "recent") } }
    func choose(_ p: RunningPreview) { let m = Core.mark(p); recent = [m] + recent.filter { $0 != m }; chosen = p; comments = []; start(open: true) }
    func typed(_ text: String) { guard let a = Core.address(text) else { problem = T.badAddress; return }; choose(previews.first { a == $0.address || a == $0.address + "/" } ?? RunningPreview(address: a, title: a.replacingOccurrences(of: "^https?://", with: "", options: .regularExpression), folder: nil, icon: nil)) }
    func setTablet(_ on: Bool) { tablet = on; start(open: true) }

    private func start(open: Bool) {
        guard let p = chosen else { return }
        stopProcess(); problem = nil; run += 1; let mine = run
        guard let node = Shell.node() else { problem = T.noNode; return }
        guard let engine = Bundle.main.resourceURL?.appending(path: "engine/bin/clickbrief.js") else { return }
        let out = Core.commentsFolder(for: p.address, project: p.folder, data: data); let task = Process(), answer = Pipe(), errors = Pipe(), hold = Pipe()
        task.executableURL = node; task.arguments = [engine.path, p.address, "--json", "--port", "auto", "--lang", T.italian ? "it" : "en", "--out", out.path] + (tablet ? ["--lan"] : [])
        task.standardOutput = answer; task.standardError = errors; task.standardInput = hold
        task.terminationHandler = { _ in
            let words = String(decoding: errors.fileHandleForReading.availableData, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
            Task { @MainActor in if self.run == mine { self.ready = nil; self.problem = words.isEmpty ? T.stopped : words } }
        }
        do { try task.run() } catch { problem = error.localizedDescription; return }
        process = task; input = hold
        Task.detached {
            var line = Data(); while !line.contains(10) { let d = answer.fileHandleForReading.availableData; if d.isEmpty { return }; line.append(d) }
            guard let r = try? JSONDecoder().decode(Ready.self, from: line) else { return }
            await MainActor.run { if self.run == mine { self.ready = r; self.readComments(); if open { self.openBrowser() } } }
        }
    }

    private func stopProcess() { run += 1; ready = nil; process?.terminationHandler = nil; try? input?.fileHandleForWriting.close(); process?.terminate(); process?.waitUntilExit(); process = nil; input = nil }
    func leave() { stopProcess(); chosen = nil; tablet = false; problem = nil; comments = []; badge() }
    func quit() { stopProcess() }
    func openBrowser() { if let r = ready, let u = URL(string: r.local) { NSWorkspace.shared.open(u) } }
    func showFolder() { if let r = ready { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: r.out).appending(path: "prompt.md")]) } }
    func copyPrompt() -> Bool {
        guard let r = ready, let text = try? String(contentsOf: URL(fileURLWithPath: r.out).appending(path: "prompt.md"), encoding: .utf8) else { return false }
        NSPasteboard.general.clearContents(); return NSPasteboard.general.setString(text, forType: .string)
    }
    private func readComments() {
        guard let r = ready, let d = try? Data(contentsOf: URL(fileURLWithPath: r.out).appending(path: "comments.json")) else { return }
        let now = Core.comments(d); if now != comments { comments = now; badge() }
    }
    private func badge() { NSApp.dockTile.badgeLabel = comments.isEmpty ? nil : String(comments.count) }
}
