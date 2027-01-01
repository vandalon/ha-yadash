"""The fixed YADASH connection, exercised with SoCo codecs and fake HTTP."""
import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from xml.sax.saxutils import escape

import pytest

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parent.parent)]
import ha_stub  # noqa: E402

pytest.importorskip("voluptuous")
UID = "RINCON_00112233445501400"
OTHER = "RINCON_00112233446601400"
ADDRESS = "192.168.9.4"
SPOTIFY = "https://open.spotify.com/track/" + "A" * 22
URI = "x-sonos-spotify:spotify%3atrack%3a" + "A" * 22
OLD = "x-sonos-spotify:spotify%3atrack%3a" + "B" * 22


@pytest.mark.parametrize("address,uid", [
    ("https://192.168.9.4", UID), ("8.8.8.8", UID), (ADDRESS, "wrong"),
])
def test_sonos_binding_requires_a_private_address_and_uid(address, uid):
    c = ha_stub.load("custom_components.yadash.cards.sonos_cards.connections", websocket_handlers=True)
    with pytest.raises(ValueError):
        c.SonosBinding(address, uid)


def test_sonos_binding_preserves_an_existing_short_uid():
    c = ha_stub.load("custom_components.yadash.cards.sonos_cards.connections", websocket_handlers=True)
    uid = "RINCON_0011223344551400"
    assert c.SonosBinding(ADDRESS, uid).uid == uid


def test_wrong_sonos_binding_never_reads_core_runtime():
    t = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover", websocket_handlers=True)
    t.er.async_get.return_value.async_get.return_value = SimpleNamespace(
        platform="sonos", domain="media_player", unique_id=OTHER, disabled_by=None,
    )
    keys = t.own_subentries.__globals__
    owner = SimpleNamespace(subentries={"s": SimpleNamespace(subentry_type=keys["SONOS_SUBENTRY"], unique_id=UID)})
    config_entries = Mock()
    hass = SimpleNamespace(data={keys["OWNER"]: owner}, config_entries=config_entries,
                           states={"media_player.room": SimpleNamespace(attributes={})})
    with pytest.raises(RuntimeError, match="Set up the Sonos speaker"):
        t._sonos_speaker(hass, "media_player.room")
    config_entries.async_get_entry.assert_not_called()


def response(**values):
    xml = "".join(f"<{key}>{escape(str(value))}</{key}>" for key, value in values.items())
    return f'<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><Response>{xml}</Response></s:Body></s:Envelope>'


def topology(coordinator=UID, member=UID, address=ADDRESS, extra=""):
    return (f'<ZoneGroups><ZoneGroup Coordinator="{coordinator}">'
            f'<ZoneGroupMember UUID="{member}" Location="http://{address}:1400/xml/device_description.xml" />'
            f'{extra}</ZoneGroup></ZoneGroups>')


def didl(*uris):
    rows = "".join(f'<item id="Q:0/{i}" parentID="Q:0" restricted="true"><dc:title>Track</dc:title>'
                   f'<upnp:class>object.item.audioItem.musicTrack</upnp:class>'
                   f'<res protocolInfo="sonos.com-spotify:*:*:*">{uri}</res></item>' for i, uri in enumerate(uris, 1))
    return ('<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" '
            'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/">'
            f'{rows}</DIDL-Lite>')


@pytest.mark.parametrize("member", [UID, OTHER])
def test_sonos_registration_checks_the_exact_topology_uid(monkeypatch, member):
    pytest.importorskip("soco")
    c = ha_stub.load("custom_components.yadash.cards.sonos_cards.connections", websocket_handlers=True)
    ctl = c.SonosConnection(c.SonosBinding(ADDRESS, UID), {UID})
    send = Mock(return_value={"ZoneGroupState": topology(member=member)})
    queue = Mock()
    monkeypatch.setattr(ctl, "_send", send)
    monkeypatch.setattr(ctl, "get_queue", queue)
    if member != UID:
        with pytest.raises(c.SonosIdentityError):
            ctl.verify_identity()
        queue.assert_not_called()
        return
    ctl.verify_identity()
    queue.assert_called_once_with(max_items=0)


@pytest.mark.parametrize("outcome", ["ordered", "wrong_uid", "wrong_group", "redirect", "changed_queue", "stale_update"])
def test_fixed_sonos_transport_uses_real_soco_codecs(monkeypatch, outcome):
    pytest.importorskip("soco")
    c = ha_stub.load("custom_components.yadash.cards.sonos_cards.connections", websocket_handlers=True)
    t = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover", websocket_handlers=True)
    monkeypatch.setattr(t, "SonosConnection", c.SonosConnection)
    group = topology(
        member=OTHER if outcome == "wrong_uid" else UID,
        extra=f'<ZoneGroupMember UUID="{OTHER}"/>' if outcome == "wrong_group" else "",
    )
    tracked = []
    browses = iter([(URI, OLD if outcome != "changed_queue" else URI), (URI,)])
    revisions = iter([81, 83 if outcome == "stale_update" else 82])

    class HTTP:
        def __init__(self, host, port, *, timeout):
            assert host == ADDRESS and port == 1400 and timeout in (5, 10)

        def request(self, method, path, body, headers):
            action = headers["SOAPACTION"].split("#")[1].rstrip('"')
            expected_path = {
                "GetZoneGroupState": "/ZoneGroupTopology/Control",
                "Browse": "/MediaServer/ContentDirectory/Control",
            }.get(action, "/MediaRenderer/AVTransport/Control")
            assert method == "POST" and path == expected_path
            tracked.append((action, body))

        def getresponse(self):
            action, _ = tracked[-1]
            status = 307 if outcome == "redirect" else 200
            if action == "Browse":
                items = next(browses)
                text = response(Result=didl(*items), NumberReturned=len(items), TotalMatches=len(items),
                                UpdateID=next(revisions))
            else:
                text = {
                    "GetZoneGroupState": response(ZoneGroupState=group),
                    "AddURIToQueue": response(FirstTrackNumberEnqueued=1),
                    "GetPositionInfo": response(Track=1, TrackURI=URI),
                    "RemoveTrackRangeFromQueue": response(NewUpdateID=82),
                }[action]
            return SimpleResponse(status, text.encode())

        def close(self):
            pass

    class SimpleResponse:
        def __init__(self, status, body):
            self.status, self.body = status, body

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def read(self, size):
            return self.body[:size]

    monkeypatch.setattr(c, "HTTPConnection", HTTP)
    ctl = c.SonosConnection(c.SonosBinding(ADDRESS, UID), {UID})
    assert not hasattr(ctl, "zone_group_state")
    if outcome in ("wrong_uid", "wrong_group", "redirect"):
        with pytest.raises(RuntimeError):
            t._positioned_sonos_add(ctl, SPOTIFY, 1)
        assert [action for action, _ in tracked] == ["GetZoneGroupState"]
        return
    assert t._positioned_sonos_add(ctl, SPOTIFY, 1) == 1
    assert b"<DesiredFirstTrackNumberEnqueued>1</DesiredFirstTrackNumberEnqueued>" in tracked[-1][1]
    expected = [{"media_content_id": URI}, {"media_content_id": OLD}]
    if outcome in ("changed_queue", "stale_update"):
        with pytest.raises(RuntimeError):
            t._remove_sonos_suffix(ctl, expected, 1)
        if outcome == "changed_queue":
            assert not any(action == "RemoveTrackRangeFromQueue" for action, _ in tracked)
    else:
        t._remove_sonos_suffix(ctl, expected, 1)
        _, remove = tracked[-2]
        assert b"<StartingIndex>2</StartingIndex>" in remove and b"<UpdateID>81</UpdateID>" in remove


def test_owned_ma_connection_preserves_home_assistant_queue_permissions(monkeypatch):
    api = ha_stub.load("custom_components.yadash.cards.sonos_cards.ma_api", websocket_handlers=True)
    entry_a = SimpleNamespace(platform="music_assistant", domain="media_player", config_entry_id="ma",
                              entity_id="media_player.a", unique_id="readable", disabled_by=None, device_id=None)
    entry_b = SimpleNamespace(platform="music_assistant", domain="media_player", config_entry_id="ma",
                              entity_id="media_player.b", unique_id="hidden", disabled_by=None, device_id=None)
    api.er.async_get.return_value.entities = {"a": entry_a, "b": entry_b}
    route = AsyncMock(return_value=[{"queue_id": "readable"}, {"queue_id": "hidden"}])
    monkeypatch.setattr(api, "ma_call", route)
    monkeypatch.setattr(api, "POLICY_READ", "read")
    monkeypatch.setattr(api, "POLICY_CONTROL", "control")
    monkeypatch.setattr(api, "own_ma_connection", lambda hass: SimpleNamespace(entry_id="ma", token="synthetic"))
    hass = SimpleNamespace(data={})
    permissions = SimpleNamespace(check_entity=lambda entity, policy: entity == "media_player.a" and policy == "read")
    client = SimpleNamespace(user=SimpleNamespace(is_admin=False, permissions=permissions),
                             send_result=Mock(), send_error=Mock())

    def request(command, args):
        asyncio.run(api.ws_ma_api(hass, client, {"id": 1, "command": command, "args": args}))

    request("player_queues/all", {})
    client.send_result.assert_called_once_with(1, {"content": [{"queue_id": "readable"}]})
    for command, args in (
        ("player_queues/items", {"queue_id": "hidden"}),
        ("player_queues/next", {"queue_id": "readable"}),
        ("music/search", {"username": "another-account"}),
    ):
        request(command, args)
    assert client.send_error.call_count == 3
    assert route.await_count == 1


def test_art_uses_authorized_ma_host_without_reading_core_configuration(monkeypatch):
    art = ha_stub.load("custom_components.yadash.cards.sonos_cards.art_cache", websocket_handlers=True)
    entries = Mock()
    hass = SimpleNamespace(data={}, config_entries=entries, own=None)
    monkeypatch.setattr(art, "own_ma_connection", lambda hass: hass.own)
    assert art.ma_bases(hass) == []
    hass.own = SimpleNamespace(url="https://ma.example.test")
    assert art.ma_bases(hass) == ["https://ma.example.test"]
    entries.async_entries.assert_not_called()


def test_browser_response_keeps_provider_and_redacts_authentication():
    api = ha_stub.load("custom_components.yadash.cards.sonos_cards.ma_api", websocket_handlers=True)
    assert api._browser_result({"provider": "spotify", "nested": [{"access_token": "private"}]}) == {
        "provider": "spotify", "nested": [{}],
    }
