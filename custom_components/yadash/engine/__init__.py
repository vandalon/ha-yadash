"""Pure-Python dashboard engine (no Home Assistant imports): discovery, option defaults, generator.

Input is a *snapshot* dict that the integration builds from the registries (and tests build from websocket dumps):
  states:   {entity_id: {"state": str, "attributes": {...}}}
  entities: entity registry rows (entity_id, area_id, device_id, hidden_by, disabled_by, entity_category, platform, ...)
  devices:  device registry rows (id, area_id, name, name_by_user)
  areas:    area registry rows (area_id, name, icon, floor_id, temperature_entity_id, humidity_entity_id)
  floors:   floor registry rows (floor_id, name, icon, level)
"""
