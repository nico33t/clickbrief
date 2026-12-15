import XCTest
@testable import ClickbriefCore

final class CoreTests: XCTestCase {
    func testListeners() {
        let l = Core.listeners("p10\ncnode\nf1\nn127.0.0.1:3000\nf2\nn[::1]:3000\np11\ncControlCenter\nn*:5000\np12\ncPython\nn*:8000\nn*:60000\n")
        XCTAssertEqual(l, [Listener(pid: 10, command: "node", port: 3000), Listener(pid: 12, command: "Python", port: 8000)])
    }
    func testPage() {
        XCTAssertEqual(Core.title("<head><title>\n Orders &amp; more </title>"), "Orders & more"); XCTAssertNil(Core.title("<title></title>"))
        XCTAssertEqual(Core.iconPath("<link rel=\"stylesheet\" href=\"a.css\"><link rel=\"icon\" href=\"/i.svg\">"), "/i.svg")
        XCTAssertTrue(Core.isOurs("<script src=\"/__clickbrief/overlay.js\">"))
    }
    func testAddress() {
        XCTAssertEqual(Core.address(" 3000 "), "http://localhost:3000"); XCTAssertEqual(Core.address("localhost:3000/a"), "http://localhost:3000/a"); XCTAssertEqual(Core.address("preview.example.com"), "https://preview.example.com")
        for bad in ["", "hello", "two words", "file:///etc", "javascript:alert(1)"] { XCTAssertNil(Core.address(bad), bad) }
    }
    func testFolders() throws {
        let root = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString); let data = root.appending(path: "data"); let server = root.appending(path: "shop/services/server"); let own = root.appending(path: "shop/clickbrief")
        for d in [server, own] { try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true) }
        XCTAssertEqual(Core.commentsFolder(for: "http://localhost:3000", project: server, data: data).lastPathComponent, "shop localhost-3000")
        try Data(#"{"version":1,"target":"http://localhost:3000","comments":[]}"#.utf8).write(to: own.appending(path: "comments.json"))
        XCTAssertEqual(Core.commentsFolder(for: "http://localhost:3000/x", project: server, data: data).path, own.standardizedFileURL.path)
        XCTAssertNotEqual(Core.commentsFolder(for: "http://localhost:4000", project: server, data: data).path, own.standardizedFileURL.path)
        XCTAssertEqual(Core.commentsFolder(for: "https://a.example/../x", project: nil, data: data).lastPathComponent, "a.example")
    }
    func testNamesAndOrder() {
        XCTAssertEqual(Core.projectName(URL(fileURLWithPath: "/Users/a/Work/2026-12-15_My_Shop/services/server")), "My Shop"); XCTAssertEqual(Core.projectName(URL(fileURLWithPath: "/Users/a/web")), "web"); XCTAssertNil(Core.projectName(URL(fileURLWithPath: "/")))
        let all = [3000, 4000, 5000].map { RunningPreview(address: "http://localhost:\($0)", title: "", folder: nil, icon: nil) }
        XCTAssertEqual(Core.sorted(all, recent: ["http://localhost:5000"]).map { String($0.address.suffix(4)) }, ["5000", "3000", "4000"])
    }
    func testComments() {
        let c = Core.comments(Data(#"{"comments":[{"n":1,"kind":"change","text":"a","status":"open"},{"n":2,"kind":"keep","text":"b","status":"done"}]}"#.utf8))
        XCTAssertEqual(c.map(\.n), [1])
    }

    func testConnection() throws {
        let mine = Core.settings(node: "/bin/node", engine: "/Applications/My \"App\"/clickbrief.js"); XCTAssertTrue(mine.contains("/Applications/My"))
        XCTAssertTrue(Core.isConnected(Data(mine.utf8), node: "/bin/node", engine: "/Applications/My \"App\"/clickbrief.js"))
        XCTAssertFalse(Core.isConnected(Data(mine.utf8), node: "/bin/node", engine: "/elsewhere/clickbrief.js"))
        XCTAssertFalse(Core.isConnected(Data(#"{"mcpServers":{"other":{"type":"http","url":"https://a"}}}"#.utf8), node: "a", engine: "b")); XCTAssertFalse(Core.isConnected(Data("{".utf8), node: "a", engine: "b"))
    }
}
