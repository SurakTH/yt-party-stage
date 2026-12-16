using PartyKaraokeController.Services;
using Xunit;

namespace PartyKaraokeController.Tests;

public sealed class UpdateCheckerTests
{
    [Theory]
    [InlineData("2.1.0", "2.2.0", -1)]
    [InlineData("v2.2.0", "2.2.0", 0)]
    [InlineData("2.3.0", "2.2.0", 1)]
    [InlineData("2.2.0-beta.1", "2.2.0", 0)]
    [InlineData("1.9.9", "1.10.0", -1)]
    public void CompareSemVer_OrdersVersionsAccurately(string current, string latest, int expectedSign)
    {
        var cmp = UpdateChecker.CompareSemVer(current, latest);
        Assert.Equal(expectedSign, Math.Sign(cmp));
    }
}
