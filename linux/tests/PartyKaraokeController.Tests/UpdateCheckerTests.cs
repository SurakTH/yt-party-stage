using PartyKaraokeController.Services;
using Xunit;

namespace PartyKaraokeController.Tests;

public class UpdateCheckerTests
{
    [Theory]
    [InlineData("2.3.2", "2.4.0", -1)]
    [InlineData("2.3.2", "v2.3.3", -1)]
    [InlineData("2.3.2", "2.3.2", 0)]
    [InlineData("2.3.2", "v2.3.2-rc.1", 0)]
    [InlineData("2.4.0", "2.3.9", 1)]
    [InlineData("3.0.0", "2.99.99", 1)]
    public void CompareSemVer_ReturnsExpectedOrdering(string current, string latest, int expected)
    {
        var actual = Math.Sign(UpdateChecker.CompareSemVer(current, latest));
        Assert.Equal(expected, actual);
    }
}
