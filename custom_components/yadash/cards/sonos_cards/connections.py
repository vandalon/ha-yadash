"""Operator-authorized connections for Music Assistant and fixed Sonos endpoints."""
from __future__ import annotations

import re
from contextlib import closing
from dataclasses import dataclass, field
from http.client import HTTPConnection
from ipaddress import IPv4Address, IPv4Network
from types import SimpleNamespace
from urllib.parse import urlsplit
from xml.etree import ElementTree

from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import issue_registry as ir

OWNER = "yadash_sonos_owner"
TRANSFER_LOCK = "sonos_cards_takeover_lock"
MA_SUBENTRY = "music_assistant_connection"
SONOS_SUBENTRY = "sonos_connection"
_LOCAL_NETWORKS = tuple(IPv4Network(net) for net in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))
_CONNECTION_GUIDE = "https://github.com/vandalon/ha-yadash/blob/v0.5.3-beta02/docs/SONOS-CONNECTIONS.md"
_SONOS_UID = re.compile(r"RINCON_[A-F0-9]{12}0?1400")
_MAX_RESPONSE = 4 * 1024 * 1024
_PORT = 1400


def valid_sonos_uid(uid: str) -> bool:
    """Validate the exact UID reported by the native Sonos registry."""
    return isinstance(uid, str) and _SONOS_UID.fullmatch(uid) is not None


class SonosIdentityError(HomeAssistantError):
    """The address did not identify itself as the selected Sonos speaker."""


@dataclass(frozen=True)
class SonosBinding:
    address: str
    uid: str

    def __post_init__(self) -> None:
        if not valid_sonos_uid(self.uid):
            raise ValueError("A Sonos device UID is required")
        if not isinstance(self.address, str) or not any(
            IPv4Address(self.address) in network for network in _LOCAL_NETWORKS
        ):
            raise ValueError("A local IPv4 address is required")


@dataclass(frozen=True)
class MaConnection:
    """A Music Assistant account explicitly authorized for the bundled cards."""

    url: str
    token: str = field(repr=False)
    entry_id: str
    stream_port: int
    server_id: str
    username: str
    user_id: str = ""
    provider: str = ""

    def __post_init__(self) -> None:
        parsed = urlsplit(self.url)
        if (parsed.scheme not in ("http", "https") or not parsed.hostname
                or parsed.username is not None or parsed.password is not None
                or parsed.query or parsed.fragment or parsed.port == 0
                or any(c.isspace() or c == "\\" or ord(c) < 33 for c in self.url)
                or not self.token or any(ord(c) < 33 or ord(c) > 126 for c in self.token)
                or not self.server_id or not self.entry_id or not self.username
                or type(self.stream_port) is not int or not 1 <= self.stream_port <= 65535):
            raise ValueError("Invalid Music Assistant connection settings")


def own_subentries(hass, subentry_type):
    """Read the currently loaded YADASH entry. No binding survives unload."""
    owner = hass.data.get(OWNER)
    if owner is None:
        return ()
    return tuple(s for s in owner.subentries.values() if s.subentry_type == subentry_type)


def connection_issue(hass, subentry_type, reason=None, *, issue_id=None):
    if OWNER not in hass.data:
        return
    issue_id = issue_id or subentry_type
    if reason is None:
        ir.async_delete_issue(hass, "yadash", issue_id)
    else:
        section = "music-assistant" if subentry_type == MA_SUBENTRY else "native-sonos"
        ir.async_create_issue(
            hass, "yadash", issue_id, is_fixable=False, severity=ir.IssueSeverity.WARNING,
            translation_key=f"{subentry_type}_{reason}",
            translation_placeholders={
                "setup_url": f"{_CONNECTION_GUIDE}#{section}",
                "upgrade_url": f"{_CONNECTION_GUIDE}#upgrading-an-existing-setup",
            },
        )


def clear_connection_issues(hass):
    for subentry_type in (MA_SUBENTRY, SONOS_SUBENTRY):
        connection_issue(hass, subentry_type)


class _Transport:
    """Only the fixed AVTransport actions used by the handoff and share link plugin."""

    def __init__(self, send, service) -> None:
        self._send, self._service = send, service

    def AddURIToQueue(self, args, *, timeout):
        return self._send(self._service, "AddURIToQueue", args, timeout)

    def RemoveTrackRangeFromQueue(self, args, *, timeout):
        return self._send(self._service, "RemoveTrackRangeFromQueue", args, timeout)

    def position(self):
        return self._send(self._service, "GetPositionInfo", [("InstanceID", 0)])

    def media(self):
        return self._send(self._service, "GetMediaInfo", [("InstanceID", 0)])


class SonosConnection:
    """Connect only to an authorized device address, without creating any SoCo player object."""

    def __init__(self, binding: SonosBinding, group: set[str]) -> None:
        try:
            from soco.data_structures import Queue
            from soco.data_structures_entry import from_didl_string
            from soco.plugins.sharelink import ShareLinkPlugin
            from soco.services import AVTransport, ContentDirectory, ZoneGroupTopology
        except ImportError:
            raise HomeAssistantError("The Sonos integration must be available for the YADASH connection") from None

        self.binding, self.group = binding, group
        self._queue_type, self._decode_queue = Queue, from_didl_string
        endpoint = SimpleNamespace(ip_address=binding.address, base_url=f"http://{binding.address}:{_PORT}")
        self._directory = ContentDirectory(endpoint)
        self._topology = ZoneGroupTopology(endpoint)
        self.avTransport = _Transport(self._send, AVTransport(endpoint))
        self.share_link = ShareLinkPlugin(self)

    def _send(self, service, action: str, args: list, timeout: int = 5) -> dict:
        headers, body = service.build_command(action, args)
        # HTTPConnection neither follows redirects nor uses environment proxies.
        with closing(HTTPConnection(self.binding.address, _PORT, timeout=timeout)) as client:
            client.request("POST", service.control_url, body.encode("utf-8"), headers)
            with client.getresponse() as response:
                status, payload = response.status, response.read(_MAX_RESPONSE + 1)
        if len(payload) > _MAX_RESPONSE:
            raise HomeAssistantError("The Sonos response exceeds the supported size")
        decoded = payload.decode("utf-8")
        if status == 500:
            service.handle_upnp_error(decoded)
        if status != 200:
            raise HomeAssistantError(f"Sonos refused the {action} request (HTTP {status})")
        return service.unwrap_arguments(decoded) or {}

    def _groups(self):
        result = self._send(self._topology, "GetZoneGroupState", [])
        return ElementTree.fromstring(result["ZoneGroupState"]).iter("ZoneGroup")

    def _matches(self, member) -> bool:
        if member.get("UUID") != self.binding.uid:
            return False
        location = urlsplit(member.get("Location", ""))
        return (location.scheme == "http" and location.hostname == self.binding.address
                and location.port == _PORT and location.username is None and location.password is None)

    def verify_identity(self) -> None:
        if not any(self._matches(member) for group in self._groups() for member in group.findall("ZoneGroupMember")):
            raise SonosIdentityError("The Sonos endpoint did not identify itself as the selected speaker")
        self.get_queue(max_items=0)

    def require_coordinator(self) -> None:
        for group in self._groups():
            if group.get("Coordinator") != self.binding.uid:
                continue
            members = group.findall("ZoneGroupMember")
            visible = {member.get("UUID") for member in members if member.get("Invisible") != "1"}
            if visible == self.group and any(self._matches(member) for member in members):
                return
            break
        raise HomeAssistantError("The authorized Sonos speaker or its group changed during the transfer")

    def require_native_queue(self) -> None:
        self.require_coordinator()
        expected = f"x-rincon-queue:{self.binding.uid}#0"
        if self.avTransport.media().get("CurrentURI") != expected:
            raise HomeAssistantError("The speaker is not playing its native queue")

    def get_current_track_info(self) -> dict:
        position = self.avTransport.position()
        return {"playlist_position": position["Track"], "uri": position["TrackURI"]}

    def get_queue(self, *, max_items: int):
        result = self._send(self._directory, "Browse", [
            ("ObjectID", "Q:0"), ("BrowseFlag", "BrowseDirectChildren"), ("Filter", "*"),
            ("StartingIndex", 0), ("RequestedCount", max_items), ("SortCriteria", ""),
        ])
        items = self._decode_queue(result["Result"]) if result["Result"] else []
        returned = int(result["NumberReturned"])
        total = int(result["TotalMatches"])
        if len(items) != returned or returned != total:
            raise HomeAssistantError("Sonos did not return its complete queue")
        return self._queue_type(items, number_returned=returned, total_matches=total, update_id=int(result["UpdateID"]))
