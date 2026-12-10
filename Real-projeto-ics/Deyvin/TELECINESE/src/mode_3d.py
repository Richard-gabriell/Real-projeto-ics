"""Modo 3D do TELECINESE - gerencia rotação do cubo por rastreamento de mão.

Esta classe orquestra a interação entre o HandTracker, o Camera3DController
e o Renderer3D, permitindo ativar/desativar o controle 3D por gestos sem
afetar o modo 2D existente.

Fluxo:
  Mode3D.update(interaction)
    -> se mod_3D ativo: controller.update(interaction)
    -> controller.get_angles() -> (angle_x, angle_y)
    -> renderer.angle_x/y = ângulos
    -> renderer.draw_cube()

  Mode3D.toggle() - alterna entre modo 2D e 3D.
"""

from __future__ import annotations

from src.renderer_3d import Renderer3D
from src.camera_3d_controller import Camera3DController


class Mode3D:
    """Gerencia o modo 3D do TELECINESE.

    Attributes:
        enabled: Verdadeiro quando o controle por gestos 3D está ativo.
        renderer: Instância do Renderer3D responsável pelo desenho.
        controller: Instância do Camera3DController que converte gestos em ângulos.
    """

    def __init__(self, width: int = 1200, height: int = 720) -> None:
        self.enabled: bool = False
        self.renderer: Renderer3D = Renderer3D(width=width, height=height)
        self.controller: Camera3DController = Camera3DController()
        # Armazenar últimos ângulos para estabilidade ao alternar modos
        self._last_angle_x: float = self.renderer.angle_x
        self._last_angle_y: float = self.renderer.angle_y

    def toggle(self) -> None:
        """Ativa ou desativa o modo 3D.

        Quando desativa, restaura os ângulos originais do renderer
        para não causar saltos visuais.
        """
        self.enabled = not self.enabled
        if not self.enabled:
            # Restaurar ângulos originais ao desativar
            self.renderer.angle_x = 20
            self.renderer.angle_y = 30
            self._last_angle_x = 20
            self._last_angle_y = 30

    def update(self, interaction) -> None:
        """Atualiza os ângulos do cubo baseado na interação da mão.

        Só atualiza os ângulos quando o modo 3D está ativo E houver uma
        mão pinçando ativa com source "mão". Caso contrário, mantém os
        últimos ângulos para evitar jumps visuais.

        Args:
            interaction: Objeto Interaction do HandTracker com campos:
                - active (bool): pinça fechada enough?
                - source (str): "mão" ou "mouse"
                - x (float): coordenada horizontal 0..1
                - y (float): coordenada vertical 0..1
        """
        if self.enabled and interaction.active and interaction.source == "mão":
            # Atualiza o controller com os dados da mão
            self.controller.update(interaction)
            # Pega os ângulos suaves calculados
            angle_x, angle_y = self.controller.get_angles()
            # Aplica no renderer
            self.renderer.angle_x = angle_x
            self.renderer.angle_y = angle_y
            # Atualizar cache para consistência
            self._last_angle_x = angle_x
            self._last_angle_y = angle_y
        # Quando mod_3D desativado ou mão não pinçando:
        # ângulos permanecem inalterados no renderer

    def draw(self) -> None:
        """Desenha o cubo 3D usando os ângulos atuais do renderer.

        Este método não contém lógica de desenho do cube - delega
        totalmente ao Renderer3D.draw_cube(), respeitando a regra
        de não duplicar lógica.
        """
        self.renderer.draw_cube()