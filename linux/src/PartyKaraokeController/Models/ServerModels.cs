namespace PartyKaraokeController.Models;

public enum ServerPhaseKind
{
    Stopped,
    Starting,
    Running,
    Stopping,
    Failed
}

public sealed record ServerPhase(ServerPhaseKind Kind, string? ErrorMessage = null)
{
    public static readonly ServerPhase Stopped = new(ServerPhaseKind.Stopped);
    public static readonly ServerPhase Starting = new(ServerPhaseKind.Starting);
    public static readonly ServerPhase Running = new(ServerPhaseKind.Running);
    public static readonly ServerPhase Stopping = new(ServerPhaseKind.Stopping);

    public static ServerPhase Failed(string message) => new(ServerPhaseKind.Failed, message);

    public bool IsRunning => Kind == ServerPhaseKind.Running;
    public bool IsBusy => Kind is ServerPhaseKind.Starting or ServerPhaseKind.Stopping;
    public bool IsFailed => Kind == ServerPhaseKind.Failed;

    public string TitleText => Kind switch
    {
        ServerPhaseKind.Stopped => "หยุดอยู่",
        ServerPhaseKind.Starting => "กำลังเริ่มเซิร์ฟเวอร์...",
        ServerPhaseKind.Running => "พร้อมใช้งาน",
        ServerPhaseKind.Stopping => "กำลังหยุดเซิร์ฟเวอร์...",
        ServerPhaseKind.Failed => "เกิดข้อผิดพลาด",
        _ => "ไม่ทราบสถานะ"
    };
}

public enum NetworkTab
{
    Lan,
    Tailscale
}

public sealed record LogEntry(int Id, string Text);
