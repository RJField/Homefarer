import type { AvatarNode } from "@homefarer/shared";

/**
 * Draws a shared shape tree (avatars, recipe header art) into a PDFKit page.
 * The trees only use translate, scale and rotate transforms, and paths,
 * circles, ellipses and rounded rectangles, which map straight onto PDFKit.
 */
export function drawShapes(doc: PDFKit.PDFDocument, nodes: AvatarNode[]): void {
  for (const n of nodes) drawNode(doc, n);
}

function drawNode(doc: PDFKit.PDFDocument, n: AvatarNode): void {
  switch (n.tag) {
    case "g":
      doc.save();
      applyTransform(doc, n.transform);
      drawShapes(doc, n.children);
      doc.restore();
      return;
    case "path": {
      const fill = n.fill !== "none" ? n.fill : null;
      doc.path(n.d);
      if (n.stroke) {
        doc.lineWidth(n.strokeWidth ?? 1).lineCap("round").lineJoin("round");
        if (fill) doc.fillAndStroke(fill, n.stroke);
        else doc.stroke(n.stroke);
      } else if (fill) {
        doc.fill(fill);
      }
      return;
    }
    case "circle":
      doc.save();
      if (n.opacity !== undefined) doc.fillOpacity(n.opacity);
      doc.circle(n.cx, n.cy, n.r).fill(n.fill);
      doc.restore();
      return;
    case "ellipse":
      doc.ellipse(n.cx, n.cy, n.rx, n.ry).fill(n.fill);
      return;
    case "rect":
      if (n.rx > 0) doc.roundedRect(n.x, n.y, n.width, n.height, n.rx).fill(n.fill);
      else doc.rect(n.x, n.y, n.width, n.height).fill(n.fill);
      return;
  }
}

const STEP = /(translate|scale|rotate)\(([^)]*)\)/g;

/** Applies an SVG transform list such as "translate(10 20) scale(0.5)", left to right. */
export function applyTransform(doc: PDFKit.PDFDocument, transform: string): void {
  for (const [, op, args] of transform.matchAll(STEP)) {
    const v = args!.split(/[\s,]+/).filter(Boolean).map(Number);
    if (op === "translate") doc.translate(v[0] ?? 0, v[1] ?? 0);
    else if (op === "scale") doc.scale(v[0] ?? 1, v[1] ?? v[0] ?? 1, { origin: [0, 0] });
    // "rotate(a cx cy)" turns about (cx, cy), as in SVG.
    else if (op === "rotate") doc.rotate(v[0] ?? 0, { origin: [v[1] ?? 0, v[2] ?? 0] });
  }
}
