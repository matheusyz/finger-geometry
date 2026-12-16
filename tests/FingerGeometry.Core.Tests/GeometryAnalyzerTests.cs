using FingerGeometry.Core;
using FingerGeometry.Core.Models;
using Xunit;

namespace FingerGeometry.Core.Tests;

public sealed class GeometryAnalyzerTests
{
    private readonly GeometryAnalyzer _analyzer = new();

    [Fact]
    public void IdentifiesRectangleWithExact90DegreeAnglesOn16x9Frame()
    {
        var points = new List<(double, double)>
        {
            (200.0 / 1280, 200.0 / 720),
            (600.0 / 1280, 200.0 / 720),
            (600.0 / 1280, 400.0 / 720),
            (200.0 / 1280, 400.0 / 720),
        };

        var result = _analyzer.AnalyzePoints(points, 1280, 720);

        Assert.Equal("Retângulo", result.ShapeName);
        Assert.Equal("quadrilateral", result.ShapeCategory);
        Assert.Equal(4, result.VertexCount);
        Assert.Equal(360.0, result.InteriorAngleSumDegrees, precision: 0);
        Assert.All(result.Vertices, v =>
        {
            Assert.InRange(v.AngleDegrees, 89.5, 90.5);
            Assert.True(v.IsRightAngle);
        });
    }

    [Fact]
    public void IdentifiesSquareWhenAllFourSidesAndAnglesAreEqual()
    {
        var points = new List<(double, double)>
        {
            (300.0 / 1280, 200.0 / 720),
            (540.0 / 1280, 200.0 / 720),
            (540.0 / 1280, 440.0 / 720),
            (300.0 / 1280, 440.0 / 720),
        };

        var result = _analyzer.AnalyzePoints(points, 1280, 720);

        Assert.Equal("Quadrado", result.ShapeName);
        Assert.Equal(360.0, result.InteriorAngleSumDegrees, precision: 0);
    }

    [Fact]
    public void IdentifiesRightTriangleAndComputesExactAngles()
    {
        var points = new List<(double, double)>
        {
            (200.0 / 1280, 500.0 / 720),
            (500.0 / 1280, 500.0 / 720),
            (200.0 / 1280, 100.0 / 720),
        };

        var result = _analyzer.AnalyzePoints(points, 1280, 720);

        Assert.Equal("Triângulo Retângulo", result.ShapeName);
        Assert.Equal("triangle", result.ShapeCategory);
        Assert.Equal(180.0, result.InteriorAngleSumDegrees, precision: 0);
        Assert.Contains(result.Vertices, v => Math.Abs(v.AngleDegrees - 90.0) < 0.5);
    }

    [Fact]
    public void IdentifiesEquilateralTriangleWith60DegreeAngles()
    {
        double side = 300.0;
        double h = side * Math.Sqrt(3) / 2.0;

        var points = new List<(double, double)>
        {
            (400.0 / 1280, 500.0 / 720),
            ((400.0 + side) / 1280, 500.0 / 720),
            ((400.0 + side / 2.0) / 1280, (500.0 - h) / 720),
        };

        var result = _analyzer.AnalyzePoints(points, 1280, 720);

        Assert.Equal("Triângulo Equilátero", result.ShapeName);
        Assert.All(result.Vertices, v => Assert.InRange(v.AngleDegrees, 59.5, 60.5));
    }

    [Fact]
    public void IdentifiesTrapezoidWithOnePairOfParallelSides()
    {
        var points = new List<(double, double)>
        {
            (300.0 / 1280, 200.0 / 720),
            (550.0 / 1280, 200.0 / 720),
            (680.0 / 1280, 450.0 / 720),
            (170.0 / 1280, 450.0 / 720),
        };

        var result = _analyzer.AnalyzePoints(points, 1280, 720);

        Assert.Equal("Trapézio", result.ShapeName);
        Assert.Equal(4, result.VertexCount);
    }

    [Fact]
    public void FingertipExtractor_DetectsOnlyStraightExtendedFingersAndIgnoresCurledOnes()
    {
        var lm = new LandmarkPoint[21];
        lm[0] = new(0.50, 0.80, 0.0);

        lm[1] = new(0.45, 0.74, 0.0);
        lm[2] = new(0.40, 0.68, 0.0);
        lm[3] = new(0.35, 0.62, 0.0);
        lm[4] = new(0.30, 0.56, 0.0);

        lm[5] = new(0.46, 0.60, 0.0);
        lm[6] = new(0.46, 0.50, 0.0);
        lm[7] = new(0.46, 0.42, 0.0);
        lm[8] = new(0.46, 0.34, 0.0);

        SetCurledFinger(lm, 9, 0.50, 0.58);
        SetCurledFinger(lm, 13, 0.54, 0.60);
        SetCurledFinger(lm, 17, 0.58, 0.63);

        var tips = FingertipExtractor.ExtractExtendedFingertips([lm], 1280, 720);

        Assert.Equal(2, tips.Count);
    }

    private static void SetCurledFinger(LandmarkPoint[] lm, int mcpIdx, double x, double y)
    {
        lm[mcpIdx] = new(x, y, 0.0);
        lm[mcpIdx + 1] = new(x, y - 0.07, 0.0);
        lm[mcpIdx + 2] = new(x, y + 0.01, -0.02);
        lm[mcpIdx + 3] = new(x, y + 0.06, -0.01);
    }
}
