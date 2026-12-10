def export_project_3d(shapes: list) -> dict:
    return {
        "format": "handverse-gltf-ready",
        "meshes": [
            {
                "kind": shape.get("kind", "free"),
                "vertices": len(shape.get("points") or []),
            }
            for shape in shapes
        ],
    }


def export_project_2d(shapes: list) -> dict:
    return {
        "format": "handverse-svg-ready",
        "elements": len(shapes),
    }
