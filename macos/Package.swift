// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "Clickbrief",
    platforms: [.macOS(.v14)],
    targets: [
        .target(name: "ClickbriefCore", path: "Sources/ClickbriefCore"),
        .executableTarget(name: "Clickbrief", dependencies: ["ClickbriefCore"], path: "Sources/Clickbrief"),
        .testTarget(name: "ClickbriefCoreTests", dependencies: ["ClickbriefCore"], path: "Tests/ClickbriefCoreTests"),
    ]
)
