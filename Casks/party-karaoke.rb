cask "party-karaoke" do
  version "2.5.0"
  sha256 "dd4b7b009ce51d2efcb1129f54fffe96c80eea8e283c9a705a40225b4343f2c9"

  url "https://github.com/SurakTH/yt-party-stage/releases/download/v#{version}/Party-Karaoke-#{version}-macos-arm64.dmg"
  name "Party Karaoke"
  desc "Local-first YouTube Party Karaoke, MV Queue & Auto-Schedule TV controller"
  homepage "https://github.com/SurakTH/yt-party-stage"

  livecheck do
    url :url
    strategy :github_latest
  end

  depends_on macos: ">= :ventura"
  depends_on arch: :arm64

  app "Party Karaoke.app"

  zap trash: [
    "~/Library/Application Support/Party Karaoke",
  ]

  caveats <<~EOS
    Party Karaoke is open-source and ad-hoc signed (without an Apple Developer ID).
    If macOS Gatekeeper warns on first launch, open:
      System Settings -> Privacy & Security -> Open Anyway (required once).
  EOS
end
