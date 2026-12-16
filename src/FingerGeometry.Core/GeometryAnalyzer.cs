using FingerGeometry.Core.Models;

namespace FingerGeometry.Core;

public sealed class GeometryAnalyzer
{
    private const double RightAngleToleranceDeg = 10.0;
    private const double SideEqualityToleranceRatio = 0.18;
    private const double ParallelAngleToleranceDeg = 12.0;

    public ShapeAnalysisResult AnalyzeHands(
        IReadOnlyList<IReadOnlyList<LandmarkPoint>> hands,
        double frameWidth,
        double frameHeight)
    {
        double safeW = frameWidth > 10 ? frameWidth : 1280;
        double safeH = frameHeight > 10 ? frameHeight : 720;

        var fingertips = FingertipExtractor.ExtractExtendedFingertips(hands, safeW, safeH);
        return AnalyzePoints(fingertips, safeW, safeH);
    }

    public ShapeAnalysisResult AnalyzePoints(
        IReadOnlyList<(double NormX, double NormY)> normalizedPoints,
        double frameWidth,
        double frameHeight)
    {
        double safeW = frameWidth > 10 ? frameWidth : 1280;
        double safeH = frameHeight > 10 ? frameHeight : 720;

        if (normalizedPoints.Count == 0)
        {
            return ShapeAnalysisResult.Empty;
        }

        var pts = normalizedPoints
            .Select(p => new GeoPoint(p.NormX, p.NormY, p.NormX * safeW, p.NormY * safeH))
            .ToList();

        if (pts.Count == 1)
        {
            var v = new VertexInfo("A", pts[0].NormX, pts[0].NormY, pts[0].Px, pts[0].Py, 0, false);
            return new ShapeAnalysisResult(
                "Ponto",
                "point",
                "1 dedo estendido — estenda mais dedos para formar um segmento, triângulo ou quadrilátero.",
                1,
                [v],
                [],
                0,
                0,
                0);
        }

        if (pts.Count == 2)
        {
            double length = Distance(pts[0], pts[1]);
            double dx = pts[1].Px - pts[0].Px;
            double dy = pts[0].Py - pts[1].Py;
            double inclination = Math.Abs(Math.Atan2(dy, dx) * 180.0 / Math.PI);
            if (inclination > 90.0) inclination = 180.0 - inclination;
            inclination = Math.Round(inclination, 1);

            var vA = new VertexInfo("A", pts[0].NormX, pts[0].NormY, pts[0].Px, pts[0].Py, inclination, false);
            var vB = new VertexInfo("B", pts[1].NormX, pts[1].NormY, pts[1].Px, pts[1].Py, inclination, false);
            var edge = new EdgeInfo("A", "B", Math.Round(length, 1));

            return new ShapeAnalysisResult(
                "Segmento de Reta",
                "line",
                $"Inclinação de {inclination:F1}° em relação à horizontal.",
                2,
                [vA, vB],
                [edge],
                0,
                Math.Round(length, 1),
                0);
        }

        var ordered = pts.Count >= 5 ? ComputeConvexHull(pts) : SortAroundCentroid(pts);
        if (ordered.Count < 3)
        {
            return ShapeAnalysisResult.Empty;
        }

        int n = ordered.Count;
        var angles = new double[n];
        var edgeLengths = new double[n];
        var vertices = new List<VertexInfo>(n);
        var edges = new List<EdgeInfo>(n);

        for (int i = 0; i < n; i++)
        {
            var prev = ordered[(i - 1 + n) % n];
            var curr = ordered[i];
            var next = ordered[(i + 1) % n];

            double angle = ComputeInteriorAngleDegrees(prev, curr, next);
            angles[i] = angle;

            double edgeLen = Distance(curr, next);
            edgeLengths[i] = edgeLen;

            string label = ((char)('A' + i)).ToString();
            string nextLabel = ((char)('A' + ((i + 1) % n))).ToString();
            bool isRight = Math.Abs(angle - 90.0) <= RightAngleToleranceDeg;

            vertices.Add(new VertexInfo(
                label,
                Math.Round(curr.NormX, 4),
                Math.Round(curr.NormY, 4),
                Math.Round(curr.Px, 1),
                Math.Round(curr.Py, 1),
                Math.Round(angle, 1),
                isRight));

            edges.Add(new EdgeInfo(label, nextLabel, Math.Round(edgeLen, 1)));
        }

        double angleSum = Math.Round(angles.Sum(), 1);
        double perimeter = Math.Round(edgeLengths.Sum(), 1);
        double area = Math.Round(ComputeShoelaceArea(ordered), 1);

        var (name, category, description) = ClassifyPolygon(ordered, angles, edgeLengths);

        return new ShapeAnalysisResult(
            name,
            category,
            description,
            n,
            vertices,
            edges,
            angleSum,
            perimeter,
            area);
    }

    private static (string Name, string Category, string Description) ClassifyPolygon(
        List<GeoPoint> pts,
        double[] angles,
        double[] sides)
    {
        int n = pts.Count;

        if (n == 3)
        {
            return ClassifyTriangle(angles, sides);
        }

        if (n == 4)
        {
            return ClassifyQuadrilateral(pts, angles, sides);
        }

        string baseName = n switch
        {
            5 => "Pentágono",
            6 => "Hexágono",
            7 => "Heptágono",
            8 => "Octógono",
            _ => $"Polígono de {n} lados"
        };

        double expectedAngle = (n - 2) * 180.0 / n;
        bool regularAngles = angles.All(a => Math.Abs(a - expectedAngle) <= 12.0);
        bool regularSides = AreAllNearlyEqual(sides, 0.22);

        return regularAngles && regularSides
            ? ($"{baseName} Regular", "polygon", $"{n} vértices com ângulos próximos de {expectedAngle:F0}°.")
            : (baseName, "polygon", $"{n} vértices • soma dos ângulos internos ≈ {(n - 2) * 180}°.");
    }

    private static (string Name, string Category, string Description) ClassifyTriangle(
        double[] angles,
        double[] sides)
    {
        bool hasRightAngle = angles.Any(a => Math.Abs(a - 90.0) <= 8.0);
        bool isEquilateral = angles.All(a => Math.Abs(a - 60.0) <= 8.0) && AreAllNearlyEqual(sides, 0.16);
        bool isObtuse = angles.Any(a => a > 98.0);
        bool isIsosceles =
            AreNearlyEqual(sides[0], sides[1], 0.14) ||
            AreNearlyEqual(sides[1], sides[2], 0.14) ||
            AreNearlyEqual(sides[2], sides[0], 0.14);

        if (isEquilateral)
        {
            return ("Triângulo Equilátero", "triangle", "3 lados iguais e ângulos próximos de 60°.");
        }

        if (hasRightAngle)
        {
            return isIsosceles
                ? ("Triângulo Retângulo Isósceles", "triangle", "Possui 1 ângulo reto (≈ 90°) e 2 catetos iguais.")
                : ("Triângulo Retângulo", "triangle", "Possui 1 ângulo reto (≈ 90°).");
        }

        if (isObtuse)
        {
            return isIsosceles
                ? ("Triângulo Obtusângulo Isósceles", "triangle", "Possui 1 ângulo obtuso (> 90°) e 2 lados iguais.")
                : ("Triângulo Obtusângulo", "triangle", "Possui 1 ângulo maior que 90°.");
        }

        if (isIsosceles)
        {
            return ("Triângulo Isósceles", "triangle", "Possui 2 lados e 2 ângulos equivalentes.");
        }

        return ("Triângulo Escaleno", "triangle", "3 lados e 3 ângulos diferentes (soma 180°).");
    }

    private static (string Name, string Category, string Description) ClassifyQuadrilateral(
        List<GeoPoint> pts,
        double[] angles,
        double[] sides)
    {
        bool allRightAngles = angles.All(a => Math.Abs(a - 90.0) <= 13.0);
        bool allSidesEqual = AreAllNearlyEqual(sides, SideEqualityToleranceRatio);
        bool oppSidesEqual =
            AreNearlyEqual(sides[0], sides[2], SideEqualityToleranceRatio) &&
            AreNearlyEqual(sides[1], sides[3], SideEqualityToleranceRatio);
        bool oppAnglesEqual =
            Math.Abs(angles[0] - angles[2]) <= 14.0 &&
            Math.Abs(angles[1] - angles[3]) <= 14.0;

        bool pair02Parallel = AreEdgesParallel(pts[0], pts[1], pts[2], pts[3]);
        bool pair13Parallel = AreEdgesParallel(pts[1], pts[2], pts[3], pts[0]);

        if (allRightAngles && allSidesEqual)
        {
            return ("Quadrado", "quadrilateral", "4 ângulos retos (≈ 90°) e 4 lados iguais.");
        }

        if (allRightAngles)
        {
            return ("Retângulo", "quadrilateral", "4 ângulos retos (≈ 90°) com lados opostos paralelos.");
        }

        if (allSidesEqual && oppAnglesEqual)
        {
            return ("Losango", "quadrilateral", "4 lados iguais com ângulos opostos congruentes.");
        }

        if ((pair02Parallel && pair13Parallel) || (oppSidesEqual && oppAnglesEqual))
        {
            return ("Paralelogramo", "quadrilateral", "Lados opostos paralelos e de mesmo comprimento.");
        }

        if (pair02Parallel || pair13Parallel)
        {
            return ("Trapézio", "quadrilateral", "Possui 1 par de lados opostos paralelos.");
        }

        return ("Quadrilátero", "quadrilateral", "Polígono irregular de 4 lados (soma 360°).");
    }

    private static List<GeoPoint> SortAroundCentroid(List<GeoPoint> pts)
    {
        double cx = pts.Average(p => p.Px);
        double cy = pts.Average(p => p.Py);

        return pts
            .OrderBy(p => Math.Atan2(p.Py - cy, p.Px - cx))
            .ToList();
    }

    private static List<GeoPoint> ComputeConvexHull(List<GeoPoint> pts)
    {
        var sorted = pts.OrderBy(p => p.Px).ThenBy(p => p.Py).ToList();
        var lower = new List<GeoPoint>();
        foreach (var p in sorted)
        {
            while (lower.Count >= 2 && Cross(lower[^2], lower[^1], p) <= 0)
            {
                lower.RemoveAt(lower.Count - 1);
            }
            lower.Add(p);
        }

        var upper = new List<GeoPoint>();
        for (int i = sorted.Count - 1; i >= 0; i--)
        {
            var p = sorted[i];
            while (upper.Count >= 2 && Cross(upper[^2], upper[^1], p) <= 0)
            {
                upper.RemoveAt(upper.Count - 1);
            }
            upper.Add(p);
        }

        lower.RemoveAt(lower.Count - 1);
        upper.RemoveAt(upper.Count - 1);
        lower.AddRange(upper);
        return lower;
    }

    private static double Cross(GeoPoint o, GeoPoint a, GeoPoint b) =>
        (a.Px - o.Px) * (b.Py - o.Py) - (a.Py - o.Py) * (b.Px - o.Px);

    private static double ComputeInteriorAngleDegrees(GeoPoint prev, GeoPoint curr, GeoPoint next)
    {
        double v1x = prev.Px - curr.Px;
        double v1y = prev.Py - curr.Py;
        double v2x = next.Px - curr.Px;
        double v2y = next.Py - curr.Py;

        double len1 = Math.Sqrt(v1x * v1x + v1y * v1y);
        double len2 = Math.Sqrt(v2x * v2x + v2y * v2y);
        if (len1 < 1e-6 || len2 < 1e-6)
        {
            return 0.0;
        }

        double cos = Math.Clamp((v1x * v2x + v1y * v2y) / (len1 * len2), -1.0, 1.0);
        return Math.Acos(cos) * 180.0 / Math.PI;
    }

    private static bool AreEdgesParallel(GeoPoint a1, GeoPoint a2, GeoPoint b1, GeoPoint b2)
    {
        double ax = a2.Px - a1.Px;
        double ay = a2.Py - a1.Py;
        double bx = b2.Px - b1.Px;
        double by = b2.Py - b1.Py;

        double lenA = Math.Sqrt(ax * ax + ay * ay);
        double lenB = Math.Sqrt(bx * bx + by * by);
        if (lenA < 1e-6 || lenB < 1e-6)
        {
            return false;
        }

        double absCos = Math.Clamp(Math.Abs(ax * bx + ay * by) / (lenA * lenB), 0.0, 1.0);
        double angleDiff = Math.Acos(absCos) * 180.0 / Math.PI;
        return angleDiff <= ParallelAngleToleranceDeg;
    }

    private static double ComputeShoelaceArea(List<GeoPoint> pts)
    {
        double sum = 0.0;
        int n = pts.Count;
        for (int i = 0; i < n; i++)
        {
            var a = pts[i];
            var b = pts[(i + 1) % n];
            sum += a.Px * b.Py - b.Px * a.Py;
        }
        return Math.Abs(sum) / 2.0;
    }

    private static bool AreNearlyEqual(double a, double b, double toleranceRatio)
    {
        double max = Math.Max(a, b);
        if (max < 1e-6) return true;
        return Math.Abs(a - b) / max <= toleranceRatio;
    }

    private static bool AreAllNearlyEqual(double[] values, double toleranceRatio)
    {
        double avg = values.Average();
        if (avg < 1e-6) return true;
        return values.All(v => Math.Abs(v - avg) / avg <= toleranceRatio);
    }

    private static double Distance(GeoPoint a, GeoPoint b)
    {
        double dx = a.Px - b.Px;
        double dy = a.Py - b.Py;
        return Math.Sqrt(dx * dx + dy * dy);
    }

    private readonly record struct GeoPoint(double NormX, double NormY, double Px, double Py);
}
