from __future__ import annotations
from dataclasses import dataclass, field
from typing import List, Optional, Tuple

@dataclass
class SceneObject:
    id: int
    name: str
    source_figure_id: str
    category: str
    vertices: List[Tuple[float, float, float]]
    edges: List[Tuple[int, int]]
    position: List[float] = field(default_factory=lambda: [0.0, 0.0, 0.0])
    rotation: List[float] = field(default_factory=lambda: [20.0, 30.0, 0.0])
    scale: float = 1.0
    source: str = 'demo-local'

class Scene:
    def __init__(self) -> None:
        self.objects: List[SceneObject] = []
        self.selected_object_id: Optional[int] = None
        self._next_id = 1

    def add_object(self, name: str, source_figure_id: str, category: str, vertices, edges, source: str = 'demo-local') -> SceneObject:
        offset = (len(self.objects) % 5) * 1.6 - 3.2
        depth = (len(self.objects) // 5) * -1.2
        obj = SceneObject(
            id=self._next_id,
            name=name,
            source_figure_id=source_figure_id,
            category=category,
            vertices=[tuple(v) for v in vertices],
            edges=[tuple(e) for e in edges],
            position=[offset, 0.0, depth],
            rotation=[20.0, 25.0, 0.0],
            scale=1.0,
            source=source,
        )
        self._next_id += 1
        self.objects.append(obj)
        self.selected_object_id = obj.id
        return obj

    def select_object(self, obj_id: Optional[int]) -> Optional[SceneObject]:
        self.selected_object_id = obj_id
        return self.get_selected()

    def get_selected(self) -> Optional[SceneObject]:
        for obj in self.objects:
            if obj.id == self.selected_object_id:
                return obj
        return None

    def remove_selected(self) -> None:
        if self.selected_object_id is None:
            return
        self.objects = [o for o in self.objects if o.id != self.selected_object_id]
        self.selected_object_id = self.objects[-1].id if self.objects else None

    def move_selected(self, dx: float, dy: float, dz: float = 0.0) -> bool:
        obj = self.get_selected()
        if obj is None:
            return False
        obj.position[0] += dx
        obj.position[1] += dy
        obj.position[2] += dz
        return True
