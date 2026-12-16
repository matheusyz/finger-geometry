namespace FingerGeometry.Core.Models;

public sealed record LandmarkPoint(double X, double Y, double Z = 0.0);

public sealed record VertexInfo(
    string Label,
    double NormalizedX,
    double NormalizedY,
    double PixelX,
    double PixelY,
    double AngleDegrees,
    bool IsRightAngle
);

public sealed record EdgeInfo(
    string FromLabel,
    string ToLabel,
    double LengthPx
);

public sealed record ShapeAnalysisResult(
    string ShapeName,
    string ShapeCategory,
    string Description,
    int VertexCount,
    IReadOnlyList<VertexInfo> Vertices,
    IReadOnlyList<EdgeInfo> Edges,
    double InteriorAngleSumDegrees,
    double PerimeterPx,
    double AreaPx2
)
{
    public static ShapeAnalysisResult Empty { get; } = new(
        ShapeName: "Nenhuma forma",
        ShapeCategory: "none",
        Description: "Estenda 3 ou mais dedos (de uma ou duas mãos) para formar uma figura geométrica.",
        VertexCount: 0,
        Vertices: [],
        Edges: [],
        InteriorAngleSumDegrees: 0,
        PerimeterPx: 0,
        AreaPx2: 0
    );
}
