// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "PartyKaraoke",
    platforms: [
        .macOS(.v13)
    ],
    products: [
        .library(
            name: "PartyKaraokeCore",
            targets: ["PartyKaraokeCore"]
        ),
        .executable(
            name: "PartyKaraoke",
            targets: ["PartyKaraoke"]
        )
    ],
    targets: [
        .target(
            name: "PartyKaraokeCore",
            path: "Sources/PartyKaraokeCore"
        ),
        .executableTarget(
            name: "PartyKaraoke",
            dependencies: ["PartyKaraokeCore"],
            path: "Sources/PartyKaraokeApp"
        ),
        .testTarget(
            name: "PartyKaraokeTests",
            dependencies: ["PartyKaraokeCore"],
            path: "Tests/PartyKaraokeTests"
        )
    ]
)
