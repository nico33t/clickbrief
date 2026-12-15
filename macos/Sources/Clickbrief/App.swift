import ClickbriefCore
import CoreImage.CIFilterBuiltins
import SwiftUI

@main struct ClickbriefApp: App {
    @NSApplicationDelegateAdaptor(Delegate.self) private var delegate
    @StateObject private var model = Model()
    var body: some Scene {
        Window("Clickbrief", id: "main") {
            Root().environmentObject(model).frame(width: 440, height: 600).onAppear { delegate.model = model }.task { await model.watch() }
        }
        .windowResizability(.contentSize).windowStyle(.hiddenTitleBar).commands { CommandGroup(replacing: .newItem) {} }
    }
}

@MainActor final class Delegate: NSObject, NSApplicationDelegate {
    var model: Model?
    /// Closing the window during a meeting must not take the preview away.
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { model?.chosen == nil }
    func applicationWillTerminate(_ n: Notification) { model?.quit() }
    #if DEBUG
    /// CLICKBRIEF_SHOTS=<folder>: the window saves a picture of itself every two seconds, to look at the design without screen recording.
    func applicationDidFinishLaunching(_ n: Notification) {
        // CLICKBRIEF_CONNECT=1 with a temporary CLAUDE_CONFIG_DIR: presses "Connect" by itself, to try it without touching the real settings.
        if ProcessInfo.processInfo.environment["CLICKBRIEF_CONNECT"] != nil { Task { try? await Task.sleep(for: .seconds(2)); self.model?.connect(true) } }
        guard let dir = ProcessInfo.processInfo.environment["CLICKBRIEF_SHOTS"] else { return }
        Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { _ in MainActor.assumeIsolated {
            guard let v = NSApp.windows.first(where: \.isVisible)?.contentView, let r = v.bitmapImageRepForCachingDisplay(in: v.bounds) else { return }
            v.cacheDisplay(in: v.bounds, to: r); try? r.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: dir).appending(path: "now.png"))
        } }
    }
    #endif
}

extension Color {
    static let red1 = Color(red: 0.82, green: 0.24, blue: 0.11)
    static let green1 = Color(red: 0.13, green: 0.58, blue: 0.33)
    static let tile = Color(nsColor: .controlBackgroundColor)
}

/// Hugeicons drawings from the app's resources.
struct Icon: View {
    let name: String; var size: CGFloat = 20
    private static var cache: [String: NSImage] = [:]
    @MainActor private var image: NSImage {
        if let i = Self.cache[name] { return i }
        let i = Bundle.main.url(forResource: name, withExtension: "svg", subdirectory: "icons").flatMap { NSImage(contentsOf: $0) } ?? NSImage(); i.isTemplate = true; Self.cache[name] = i; return i
    }
    var body: some View { Image(nsImage: image).resizable().scaledToFit().frame(width: size, height: size).accessibilityHidden(true) }
}

struct Root: View {
    @EnvironmentObject private var model: Model
    var body: some View {
        Group { if let p = model.chosen { Session(preview: p) } else { Chooser() } }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top).background(Color(nsColor: .windowBackgroundColor))
            .animation(NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? nil : .snappy(duration: 0.25), value: model.chosen)
    }
}

struct Press: ButtonStyle {
    var fill: Color; var ink: Color
    func makeBody(configuration c: Configuration) -> some View {
        c.label.font(.system(size: 14, weight: .semibold)).foregroundStyle(ink).frame(minHeight: 40).padding(.horizontal, 16)
            .background(fill, in: RoundedRectangle(cornerRadius: 11, style: .continuous)).opacity(c.isPressed ? 0.8 : 1).contentShape(Rectangle())
    }
}

struct Chooser: View {
    @EnvironmentObject private var model: Model
    @State private var typed = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(T.ask).font(.system(size: 24, weight: .bold)).padding(.top, 20).padding(.horizontal, 24)
            Text(model.looking ? T.looking : model.previews.isEmpty ? "" : T.askHint).font(.system(size: 13)).foregroundStyle(.secondary).padding(.horizontal, 24).padding(.top, 4).padding(.bottom, 14)
            if !model.looking && model.previews.isEmpty {
                VStack(spacing: 8) { Icon(name: "page", size: 36).foregroundStyle(.secondary); Text(T.none).font(.system(size: 15, weight: .semibold)); Text(T.noneHint).font(.system(size: 13)).foregroundStyle(.secondary).multilineTextAlignment(.center) }
                    .padding(.horizontal, 48).frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView { LazyVStack(spacing: 6) { ForEach(model.previews) { p in Row(preview: p) { model.choose(p) } } }.padding(.horizontal, 16).padding(.bottom, 12) }.frame(maxHeight: .infinity)
            }
            Agent().padding(.horizontal, 16).padding(.bottom, 12)
            Divider()
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    TextField(T.field, text: $typed).textFieldStyle(.plain).font(.system(size: 14)).padding(.horizontal, 12).frame(height: 40).background(Color.tile, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 11, style: .continuous).stroke(Color.primary.opacity(0.22))).onSubmit(go).onChange(of: typed) { model.problem = nil }
                    Button(T.open, action: go).buttonStyle(Press(fill: .primary, ink: Color(nsColor: .windowBackgroundColor))).disabled(typed.isEmpty).opacity(typed.isEmpty ? 0.4 : 1)
                }
                if let p = model.problem { Text(p).font(.system(size: 13)).foregroundStyle(Color.red1) }
            }.padding(16)
        }
    }
    private func go() { if !typed.isEmpty { model.typed(typed) } }
}

struct Row: View {
    let preview: RunningPreview; let action: () -> Void
    @State private var over = false
    private var place: String { [Core.projectName(preview.folder), preview.address.replacingOccurrences(of: "http://", with: "")].compactMap { $0 }.joined(separator: " · ") }
    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Badge(preview: preview)
                VStack(alignment: .leading, spacing: 2) { Text(preview.title).font(.system(size: 14, weight: .semibold)).lineLimit(1); Text(place).font(.system(size: 12)).foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle) }
                Spacer(minLength: 4); Icon(name: "next", size: 16).foregroundStyle(.secondary).opacity(over ? 1 : 0.5)
            }
            .padding(10).background(Color.tile.opacity(over ? 1 : 0.65), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(over ? Color.red1 : Color.primary.opacity(0.08), lineWidth: over ? 1.5 : 1)).contentShape(Rectangle())
        }.buttonStyle(.plain).onHover { over = $0 }.help(preview.folder?.path ?? preview.address)
    }
}

struct Badge: View {
    let preview: RunningPreview
    var body: some View {
        Group { if let d = preview.icon, let i = NSImage(data: d) { Image(nsImage: i).resizable().scaledToFit().frame(width: 26, height: 26) } else { Icon(name: "page", size: 20).foregroundStyle(.secondary) } }
            .frame(width: 38, height: 38).background(Color.primary.opacity(0.06), in: RoundedRectangle(cornerRadius: 10, style: .continuous)).accessibilityHidden(true)
    }
}

struct Session: View {
    @EnvironmentObject private var model: Model
    let preview: RunningPreview
    @State private var copied = false
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { model.leave() } label: { HStack(spacing: 4) { Icon(name: "back", size: 16); Text(T.change).font(.system(size: 13, weight: .medium)) }.frame(height: 28).contentShape(Rectangle()) }
                .buttonStyle(.plain).foregroundStyle(.secondary).padding(.top, 12).padding(.horizontal, 20)
            HStack(spacing: 12) {
                Badge(preview: preview)
                VStack(alignment: .leading, spacing: 2) { Text(preview.title).font(.system(size: 18, weight: .bold)).lineLimit(1); Text(preview.address).font(.system(size: 12)).foregroundStyle(.secondary).lineLimit(1) }
            }.padding(.horizontal, 24).padding(.top, 8).padding(.bottom, 16)
            if let p = model.problem {
                VStack(alignment: .leading, spacing: 12) { Text(p).font(.system(size: 14)).foregroundStyle(Color.red1).textSelection(.enabled); Button(T.retry) { model.choose(preview) }.buttonStyle(Press(fill: .primary, ink: Color(nsColor: .windowBackgroundColor))) }.padding(.horizontal, 24); Spacer()
            } else if let r = model.ready { running(r) } else { HStack(spacing: 10) { ProgressView().controlSize(.small); Text(T.starting).font(.system(size: 14)) }.padding(.horizontal, 24); Spacer() }
        }
    }

    @ViewBuilder private func running(_ r: Ready) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { model.openBrowser() } label: { HStack(spacing: 8) { Icon(name: "open", size: 18); Text(T.browser) }.frame(maxWidth: .infinity) }.buttonStyle(Press(fill: .primary, ink: Color(nsColor: .windowBackgroundColor)))
            VStack(alignment: .leading, spacing: 12) {
                Toggle(isOn: Binding(get: { model.tablet }, set: { model.setTablet($0) })) { HStack(spacing: 8) { Icon(name: "tablet", size: 18); Text(T.tablet).font(.system(size: 14, weight: .medium)) }.frame(maxWidth: .infinity, alignment: .leading) }.toggleStyle(.switch).tint(.red1)
                if model.tablet {
                    if let link = r.network.first {
                        HStack(alignment: .top, spacing: 14) {
                            QR(text: link).frame(width: 132, height: 132)
                            VStack(alignment: .leading, spacing: 10) { Text(T.tabletHint).font(.system(size: 13)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true); Button(T.copyLink) { NSPasteboard.general.clearContents(); NSPasteboard.general.setString(link, forType: .string) }.buttonStyle(.link).font(.system(size: 13, weight: .medium)) }
                        }
                    } else { Text(T.noNetwork).font(.system(size: 13)).foregroundStyle(Color.red1) }
                }
            }.padding(14).background(Color.tile, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            Agent()
        }.padding(.horizontal, 20)
        if model.comments.isEmpty {
            VStack(spacing: 6) { Text(T.empty).font(.system(size: 15, weight: .semibold)); Text(T.emptyHint).font(.system(size: 13)).foregroundStyle(.secondary).multilineTextAlignment(.center) }.padding(.horizontal, 48).frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            Text(T.count(model.comments.count)).font(.system(size: 13, weight: .semibold)).foregroundStyle(.secondary).padding(.horizontal, 24).padding(.top, 18).padding(.bottom, 6)
            ScrollView { LazyVStack(alignment: .leading, spacing: 12) { ForEach(model.comments) { c in HStack(alignment: .top, spacing: 10) {
                Text("\(c.n)").font(.system(size: 12, weight: .bold)).monospacedDigit().foregroundStyle(.white).frame(minWidth: 24, minHeight: 24).background(c.kind == "keep" ? Color(red: 0.12, green: 0.46, blue: 0.29) : .red1, in: Capsule())
                VStack(alignment: .leading, spacing: 1) { Text([T.kind(c.kind), T.state(c.status)].compactMap { $0 }.joined(separator: " · ")).font(.system(size: 12)).foregroundStyle(.secondary); Text(c.text).font(.system(size: 14)).lineLimit(3).textSelection(.enabled) } } } }.padding(.horizontal, 24).padding(.bottom, 12).frame(maxWidth: .infinity, alignment: .leading) }.frame(maxHeight: .infinity)
        }
        Divider()
        HStack(spacing: 8) {
            Button { if model.copyPrompt() { copied = true; Task { try? await Task.sleep(for: .seconds(2)); copied = false } } } label: { HStack(spacing: 8) { Icon(name: "copy", size: 18); Text(copied ? T.copied : T.copy) }.frame(maxWidth: .infinity) }
                .buttonStyle(Press(fill: .red1, ink: .white)).disabled(model.comments.isEmpty).opacity(model.comments.isEmpty ? 0.4 : 1)
            Button { model.showFolder() } label: { Icon(name: "folder", size: 18) }.buttonStyle(Press(fill: Color.primary.opacity(0.08), ink: .primary)).help(T.folder).accessibilityLabel(T.folder)
        }.padding(16)
    }
}

/// One click connects Claude Code; afterwards it only says what to write there.
struct Agent: View {
    @EnvironmentObject private var model: Model
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                Icon(name: model.connected ? "done" : "link", size: 18).foregroundStyle(model.connected ? Color.green1 : .primary)
                VStack(alignment: .leading, spacing: 2) {
                    Text(model.connected ? T.connected : T.agent).font(.system(size: 14, weight: .semibold))
                    Text(model.connected ? T.connectedHint : T.agentHint).font(.system(size: 13)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                }.frame(maxWidth: .infinity, alignment: .leading)
                if model.connecting { ProgressView().controlSize(.small) } else if !model.connected { Button(T.connect) { model.connect(true) }.buttonStyle(Press(fill: .red1, ink: .white)) }
                Menu {
                    Button(T.otherAgents) { model.copySettings() }
                    if model.connected { Button(T.disconnect) { model.connect(false) } }
                } label: { Icon(name: "more", size: 18) }.menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().accessibilityLabel(T.more)
            }
            if let p = model.connectProblem { Text(p).font(.system(size: 13)).foregroundStyle(Color.red1).textSelection(.enabled).fixedSize(horizontal: false, vertical: true) }
        }.padding(14).background(Color.tile, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

struct QR: View {
    let text: String
    var body: some View {
        let f = CIFilter.qrCodeGenerator(); f.message = Data(text.utf8); f.correctionLevel = "M"
        let image = f.outputImage.flatMap { CIContext().createCGImage($0, from: $0.extent) }
        return Group { if let image { Image(decorative: image, scale: 1).interpolation(.none).resizable().scaledToFit().padding(6).background(.white, in: RoundedRectangle(cornerRadius: 10)) } }.accessibilityLabel(text)
    }
}
