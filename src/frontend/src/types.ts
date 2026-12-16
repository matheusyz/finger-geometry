export interface LandmarkPoint {
  x: number;
  y: number;
  z: number;
}

export interface VertexInfo {
  label: string;
  normalizedX: number;
  normalizedY: number;
  pixelX: number;
  pixelY: number;
  angleDegrees: number;
  isRightAngle: boolean;
}

export interface EdgeInfo {
  fromLabel: string;
  toLabel: string;
  lengthPx: number;
}

export interface ShapeAnalysisResult {
  shapeName: string;
  shapeCategory: "none" | "point" | "line" | "triangle" | "quadrilateral" | "polygon";
  description: string;
  vertexCount: number;
  vertices: VertexInfo[];
  edges: EdgeInfo[];
  interiorAngleSumDegrees: number;
  perimeterPx: number;
  areaPx2: number;
}

export interface SavedMeasurement {
  id: string;
  timestamp: string;
  shapeName: string;
  anglesSummary: string;
  vertexCount: number;
}

export type VideoSourceMode = "webcam" | "screen";
