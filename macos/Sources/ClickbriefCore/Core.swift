import Foundation

/// A program on this Mac that accepts connections.
public struct Listener: Hashable, Sendable {
    public let pid: Int32, command: String, port: Int
    public init(pid: Int32, command: String, port: Int) { self.pid = pid; self.command = command; self.port = port }
}

/// A running preview the person can choose.
public struct RunningPreview: Identifiable, Hashable, Sendable {
    public let address: String, title: String, folder: URL?, icon: Data?
    public var id: String { address }
    public init(address: String, title: String, folder: URL?, icon: Data?) { self.address = address; self.title = title; self.folder = folder; self.icon = icon }
}

public struct Comment: Decodable, Identifiable, Hashable, Sendable {
    public let n: Int, kind: String, text: String, status: String
    public var id: Int { n }
}

public struct Ready: Decodable, Sendable { public let local: String, network: [String], out: String }

public enum Core {
    /// Programs that listen but never hold a preview; asking them would only be noise.
    static let ignored: Set<String> = ["ControlCenter", "rapportd", "AnyDesk", "ollama", "Ollama", "adb"]

    /// Reads `lsof -FpcnL`-style output: one field per line, the first letter says which.
    public static func listeners(_ text: String) -> [Listener] {
        var pid: Int32 = 0, command = "", seen = Set<Int>(), found: [Listener] = []
        for line in text.split(separator: "\n") {
            let value = String(line.dropFirst())
            switch line.first {
            case "p": pid = Int32(value) ?? 0
            case "c": command = value.replacingOccurrences(of: "\\x20", with: " ")
            case "n":
                // Ports from 49152 up are handed out at random for private use.
                guard let port = Int(value.split(separator: ":").last ?? ""), (80..<49152).contains(port), !ignored.contains(command), seen.insert(port).inserted else { continue }
                found.append(Listener(pid: pid, command: command, port: port))
            default: break
            }
        }
        return found.sorted { $0.port < $1.port }
    }

    static func first(_ pattern: String, in html: String) -> String? {
        guard let r = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive, .dotMatchesLineSeparators]), let m = r.firstMatch(in: html, range: NSRange(html.startIndex..., in: html)), let range = Range(m.range(at: 1), in: html) else { return nil }
        return String(html[range])
    }

    public static func title(_ html: String) -> String? {
        guard var t = first("<title[^>]*>(.*?)</title>", in: html) else { return nil }
        for (a, b) in [("&amp;", "&"), ("&quot;", "\""), ("&#39;", "'"), ("&#x27;", "'"), ("&lt;", "<"), ("&gt;", ">"), ("&nbsp;", " ")] { t = t.replacingOccurrences(of: a, with: b) }
        t = t.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        return t.isEmpty ? nil : t
    }

    public static func iconPath(_ html: String) -> String? {
        guard let tag = first("(<link[^>]+rel\\s*=\\s*[\"']?(?:shortcut )?icon[^>]*>)", in: html) else { return nil }
        return first("href\\s*=\\s*[\"']([^\"']+)", in: tag)
    }

    /// Clickbrief must not offer to comment on itself.
    public static func isOurs(_ html: String) -> Bool { html.contains("/__clickbrief/overlay.js") }

    /// What a person types or pastes, as an address; nil when it cannot be one.
    public static func address(_ typed: String) -> String? {
        let t = typed.trimmingCharacters(in: .whitespacesAndNewlines); guard !t.isEmpty, !t.contains(" ") else { return nil }
        let local = t.hasPrefix("localhost") || t.hasPrefix("127.") || t.hasPrefix("192.168.") || t.hasPrefix("10.")
        let full = t.contains("://") ? t : Int(t) != nil ? "http://localhost:\(t)" : (local ? "http://" : "https://") + t
        guard let u = URL(string: full), ["http", "https"].contains(u.scheme ?? ""), let host = u.host, host == "localhost" || host.contains(".") || host.contains(":") else { return nil }
        return full
    }

    static func origin(_ address: String) -> String? {
        guard let u = URL(string: address), let s = u.scheme, let h = u.host else { return nil }
        return "\(s)://\(h)" + (u.port.map { ":\($0)" } ?? "")
    }

    /// Where the comments go: the project's own `clickbrief` folder when it already holds comments on this preview, otherwise one folder per project in the app's data.
    public static func commentsFolder(for address: String, project: URL?, data: URL) -> URL {
        struct Head: Decodable { let target: String }
        var dir = project?.standardizedFileURL
        for _ in 0..<4 {
            guard let d = dir, d.pathComponents.count > 3 else { break }
            let own = d.appending(path: "clickbrief")
            if let raw = try? Data(contentsOf: own.appending(path: "comments.json")), let head = try? JSONDecoder().decode(Head.self, from: raw), head.target == origin(address) { return own }
            dir = d.deletingLastPathComponent()
        }
        let u = URL(string: address); let place = [u?.host, u?.port.map(String.init)].compactMap { $0 }.joined(separator: "-")
        let name = [projectName(project), place].compactMap { $0 }.joined(separator: " ")
        return data.appending(path: String(name.map { $0.isLetter || $0.isNumber || " .-_".contains($0) ? $0 : "-" }))
    }

    /// "site/apps/web" says little as "web": climbs to the folder that names the project, and drops a leading date.
    public static func projectName(_ folder: URL?) -> String? {
        guard let parts = folder?.standardizedFileURL.pathComponents, parts.count > 3 else { return nil }
        let generic: Set<String> = ["server", "services", "apps", "packages", "web", "app", "frontend", "client", "site", "www", "src", "public", "dist", "admin", "api"]
        let own = parts.dropFirst(3); let name = own.last { !generic.contains($0.lowercased()) } ?? own.last!
        let plain = name.replacingOccurrences(of: "^\\d{4}-\\d{2}-\\d{2}[_ -]", with: "", options: .regularExpression).replacingOccurrences(of: "_", with: " ")
        return plain.isEmpty ? name : plain
    }

    /// Whether Claude Code starts exactly this copy of Clickbrief: an entry left by a moved app or another Node.js does not count.
    public static func isConnected(_ settings: Data, node: String, engine: String) -> Bool {
        struct Server: Decodable { let command: String?, args: [String]? }
        struct File: Decodable { let mcpServers: [String: Server]? }
        guard let s = (try? JSONDecoder().decode(File.self, from: settings))?.mcpServers?["clickbrief"] else { return false }
        return s.command == node && s.args == [engine, "mcp"]
    }

    /// The same connection for other agents, in the form most of them read.
    public static func settings(node: String, engine: String) -> String {
        struct Server: Encodable { let command: String, args: [String] }
        let e = JSONEncoder(); e.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        return (try? e.encode(["mcpServers": ["clickbrief": Server(command: node, args: [engine, "mcp"])]])).map { String(decoding: $0, as: UTF8.self) } ?? ""
    }

    /// Chosen before, most recent first; the others keep their order.
    public static func sorted(_ all: [RunningPreview], recent: [String]) -> [RunningPreview] {
        let place = { (p: RunningPreview) in recent.firstIndex(of: mark(p)) ?? recent.count }
        return all.enumerated().sorted { (place($0.element), $0.offset) < (place($1.element), $1.offset) }.map(\.element)
    }
    public static func mark(_ p: RunningPreview) -> String { [projectName(p.folder), origin(p.address)].compactMap { $0 }.joined(separator: " ") }

    public static func comments(_ data: Data) -> [Comment] {
        struct File: Decodable { let comments: [Comment] }
        return ((try? JSONDecoder().decode(File.self, from: data))?.comments ?? []).filter { !["done", "removed"].contains($0.status) }
    }
}
