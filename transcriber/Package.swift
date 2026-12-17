// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "transcriber",
    platforms: [.macOS(.v14)],
    dependencies: [
        .package(url: "https://github.com/FluidInference/FluidAudio.git", exact: "0.18.7")
    ],
    targets: [
        .executableTarget(
            name: "transcriber",
            dependencies: [.product(name: "FluidAudio", package: "FluidAudio")],
            swiftSettings: [.swiftLanguageMode(.v5)]
        )
    ]
)
