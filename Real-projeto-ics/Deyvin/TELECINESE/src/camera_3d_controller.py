"""Controller that converts hand tracking data into 3D cube rotation angles.

This module bridges the gap between the HandTracker interaction data
and the Renderer3D cube rotation angles. It provides smooth, jitter-free
rotation control based on hand position, with fallback to last known angles
when no hand is actively pinching.

Compatibility:
- Works with HandTracker Interaction dataclass (src/hand_tracking.py)
- Compatible with Renderer3D.draw_cube() angle parameters
- Does not modify main.py, hand_tracking.py, or renderer_3d.py
- Falls back gracefully when no hand is detected or source is not "mão"
"""

from __future__ import annotations


class Camera3DController:
    """Maps hand tracking interaction to 3D cube rotation angles.

    Attributes:
        angle_x: Rotation angle around X axis (elevation), in degrees.
        angle_y: Rotation angle around Y axis (yaw), in degrees.
        smoothing: Factor [0..1] for smoothing angle changes per frame.
        _last_angle_x: Internal cache for smooth fallback.
        _last_angle_y: Internal cache for smooth fallback.
    """

    def __init__(self, *, smoothing: float = 0.45) -> None:
        """Initialize the controller with default cube angles.

        The default angles (angle_x=20, angle_y=30) match the
        initial state of Renderer3D.__angle_x/__angle_y.
        """
        self.angle_x: float = 20.0
        self.angle_y: float = 30.0
        self.smoothing: float = max(0.0, min(1.0, smoothing))
        self._last_angle_x: float = 20.0
        self._last_angle_y: float = 30.0

    def update(self, interaction) -> None:
        """Update cube angles based on hand tracking interaction.

        Only updates when a hand is actively pinching and the source is "mão".
        Otherwise, preserves the last computed angles for jitter-free
        fallback when the hand leaves the frame or switches source.

        Args:
            interaction: An Interaction dataclass instance from HandTracker.
                Expected fields: active (bool), source (str), x (float 0-1),
                y (float 0-1).
        """
        # Only control cube when an actual hand is pinching ("mão" source)
        if interaction.active and interaction.source == "mão":
            # Map normalized coordinates (0..1) to rotation ranges:
            # - interaction.x (horizontal) -> angle_y (yaw): full 360° turn
            # - interaction.y (vertical)    -> angle_x (pitch): -30° to +150°
            target_angle_y = interaction.x * 360.0
            target_angle_x = interaction.y * 180.0 - 30.0

            # Apply exponential smoothing to avoid abrupt motions
            self.angle_y = self._last_angle_y + (target_angle_y - self._last_angle_y) * self.smoothing
            self.angle_x = self._last_angle_x + (target_angle_x - self._last_angle_x) * self.smoothing

            # Cache the current values for the next fallback cycle
            self._last_angle_y = self.angle_y
            self._last_angle_x = self.angle_x
        # When no active hand (or source != "mão"), angles remain cached:
        # the cube keeps its last orientation without snapping back.

    def get_angles(self) -> tuple[float, float]:
        """Return the current cube rotation angles.

        Returns:
            (angle_x, angle_y) in degrees, compatible with
            Renderer3D.draw_cube(angle_x, angle_y).
        """
        return (self.angle_x, self.angle_y)