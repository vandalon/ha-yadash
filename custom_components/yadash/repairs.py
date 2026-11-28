"""Repairs fix flow for missing community cards: pick, install from the Marketplace / HACS, result (cards_install.py)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.repairs import RepairsFlow
from homeassistant.core import HomeAssistant

from .cards_install import CardsFlowMixin


class MissingCardsFlow(CardsFlowMixin, RepairsFlow):
    cards_final = True
    def __init__(self, cards: list[str]) -> None:
        self.cards_missing = cards

    async def async_step_init(self, user_input: dict[str, Any] | None = None):
        return await self.async_step_cards_pick()

    async def _cards_back(self):
        return self.async_create_entry(data={})


async def async_create_fix_flow(hass: HomeAssistant, issue_id: str, data: dict[str, Any] | None):
    return MissingCardsFlow(list((data or {}).get("cards") or []))
