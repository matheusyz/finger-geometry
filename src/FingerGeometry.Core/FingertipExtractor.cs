using FingerGeometry.Core.Models;

namespace FingerGeometry.Core;

public static class FingertipExtractor
{
    private const int ExpectedLandmarkCount = 21;
    private const double CrossHandMergeDistancePx = 16.0;

    private static readonly (int Mcp, int Pip, int Dip, int Tip)[] FourFingers =
    [
        (5, 6, 7, 8),
        (9, 10, 11, 12),
        (13, 14, 15, 16),
        (17, 18, 19, 20)
    ];

    public static List<(double NormX, double NormY)> ExtractExtendedFingertips(
        IReadOnlyList<IReadOnlyList<LandmarkPoint>> hands,
        double frameWidth,
        double frameHeight)
    {
        var rawTips = new List<(int HandIdx, double NormX, double NormY, double Px, double Py)>();

        for (int handIdx = 0; handIdx < hands.Count; handIdx++)
        {
            var lm = hands[handIdx];
            if (lm.Count != ExpectedLandmarkCount)
            {
                continue;
            }

            var wrist = ToVec3(lm[0], frameWidth, frameHeight);
            var indexMcp = ToVec3(lm[5], frameWidth, frameHeight);
            var middleMcp = ToVec3(lm[9], frameWidth, frameHeight);
            var pinkyMcp = ToVec3(lm[17], frameWidth, frameHeight);

            double palmSize = Distance3D(wrist, middleMcp);
            if (palmSize < 14.0)
            {
                continue;
            }

            var thumbCmc = ToVec3(lm[1], frameWidth, frameHeight);
            var thumbMcp = ToVec3(lm[2], frameWidth, frameHeight);
            var thumbIp = ToVec3(lm[3], frameWidth, frameHeight);
            var thumbTip = ToVec3(lm[4], frameWidth, frameHeight);

            double thumbMcpAngle = JointAngle3D(thumbCmc, thumbMcp, thumbIp);
            double thumbIpAngle = JointAngle3D(thumbMcp, thumbIp, thumbTip);
            bool thumbAwayFromIndex = Distance3D(thumbTip, indexMcp) > Distance3D(thumbIp, indexMcp) * 1.03;
            bool thumbAwayFromPinky = Distance3D(thumbTip, pinkyMcp) > palmSize * 0.78;
            bool thumbFarFromIndex = Distance3D(thumbTip, indexMcp) > palmSize * 0.42;

            if (thumbMcpAngle >= 138.0 &&
                thumbIpAngle >= 140.0 &&
                thumbAwayFromIndex &&
                thumbAwayFromPinky &&
                thumbFarFromIndex)
            {
                rawTips.Add((handIdx, lm[4].X, lm[4].Y, thumbTip.X, thumbTip.Y));
            }

            foreach (var (mcpIdx, pipIdx, dipIdx, tipIdx) in FourFingers)
            {
                var mcp = ToVec3(lm[mcpIdx], frameWidth, frameHeight);
                var pip = ToVec3(lm[pipIdx], frameWidth, frameHeight);
                var dip = ToVec3(lm[dipIdx], frameWidth, frameHeight);
                var tip = ToVec3(lm[tipIdx], frameWidth, frameHeight);

                double pipAngle = JointAngle3D(mcp, pip, dip);
                double dipAngle = JointAngle3D(pip, dip, tip);
                bool tipFurtherThanPip = Distance3D(wrist, tip) > Distance3D(wrist, pip) * 1.08;
                bool tipFurtherThanMcp = Distance3D(wrist, tip) > Distance3D(wrist, mcp) * 1.25;

                if (pipAngle >= 145.0 && dipAngle >= 145.0 && tipFurtherThanPip && tipFurtherThanMcp)
                {
                    rawTips.Add((handIdx, lm[tipIdx].X, lm[tipIdx].Y, tip.X, tip.Y));
                }
            }
        }

        // une pontas em pinça apenas entre mãos diferentes
        var merged = new List<(int HandIdx, double NormX, double NormY, double Px, double Py)>();
        foreach (var tip in rawTips)
        {
            int existingIdx = merged.FindIndex(m =>
                m.HandIdx != tip.HandIdx &&
                Distance2D(m.Px, m.Py, tip.Px, tip.Py) < CrossHandMergeDistancePx);

            if (existingIdx >= 0)
            {
                var e = merged[existingIdx];
                merged[existingIdx] = (
                    e.HandIdx,
                    (e.NormX + tip.NormX) / 2.0,
                    (e.NormY + tip.NormY) / 2.0,
                    (e.Px + tip.Px) / 2.0,
                    (e.Py + tip.Py) / 2.0
                );
            }
            else
            {
                merged.Add(tip);
            }
        }

        return merged.Select(m => (m.NormX, m.NormY)).ToList();
    }

    private readonly record struct Vec3(double X, double Y, double Z);

    private static Vec3 ToVec3(LandmarkPoint p, double w, double h) =>
        new(p.X * w, p.Y * h, p.Z * w);

    private static double Distance2D(double ax, double ay, double bx, double by)
    {
        double dx = ax - bx;
        double dy = ay - by;
        return Math.Sqrt(dx * dx + dy * dy);
    }

    private static double Distance3D(Vec3 a, Vec3 b)
    {
        double dx = a.X - b.X;
        double dy = a.Y - b.Y;
        double dz = a.Z - b.Z;
        return Math.Sqrt(dx * dx + dy * dy + dz * dz);
    }

    private static double JointAngle3D(Vec3 a, Vec3 b, Vec3 c)
    {
        double v1x = a.X - b.X;
        double v1y = a.Y - b.Y;
        double v1z = a.Z - b.Z;
        double v2x = c.X - b.X;
        double v2y = c.Y - b.Y;
        double v2z = c.Z - b.Z;

        double l1 = Math.Sqrt(v1x * v1x + v1y * v1y + v1z * v1z);
        double l2 = Math.Sqrt(v2x * v2x + v2y * v2y + v2z * v2z);
        if (l1 < 1e-6 || l2 < 1e-6)
        {
            return 0.0;
        }

        double cos = Math.Clamp((v1x * v2x + v1y * v2y + v1z * v2z) / (l1 * l2), -1.0, 1.0);
        return Math.Acos(cos) * 180.0 / Math.PI;
    }
}
