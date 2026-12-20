cask "party-karaoke" do
  version "2.4.0"
  sha256 "36abf753199ad7d7b5593ad820299e457cfa8bcb73a16db24b7ace21057f7b00"

  url "https://github.com/SurakTH/yt-party-stage/releases/download/v#{version}/Party-Karaoke-#{version}-arm64.dmg"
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
