"""Background chat jobs: a turn runs on the server, so it finishes when the window or app closes.

The card starts a job (`chat_assistant/send`), stores its id in the chat, and watches it
(`chat_assistant/job`). Finished jobs are kept for an hour so any device can pick up the reply.
"""
from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import voluptuous as vol
from homeassistant.components import conversation, websocket_api
from homeassistant.core import Context, HomeAssistant, callback

from .const import (
    CONF_ASSIST_TARGET,
    CONF_JOB_TTL_MIN,
    CONF_REPLACE_ASSIST,
    DEFAULT_JOB_TTL_MIN,
    DOMAIN,
)

_LOGGER = logging.getLogger(__name__)

JOB_TIMEOUT = 900     # a single turn may take at most 15 minutes
MAX_RUNNING = 5       # per user
LOCAL_AGENT = "conversation.home_assistant"


@dataclass
class Job:
    id: str
    user_id: str
    status: str = "running"     # running | done | error | cancelled
    text: str = ""
    conversation_id: str | None = None
    response_type: str | None = None
    error: str | None = None
    finished: float | None = None
    listeners: list[Callable[[dict[str, Any]], None]] = field(default_factory=list)
    task: asyncio.Task | None = None

    def payload(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "text": self.text,
            "conversation_id": self.conversation_id,
            "response_type": self.response_type,
            "error": self.error,
        }


def _jobs(hass: HomeAssistant) -> dict[str, Job]:
    return hass.data.setdefault(f"{DOMAIN}_jobs", {})


def _ttl(hass: HomeAssistant) -> int:
    """Seconds a finished job stays readable (integration option, default 60 min)."""
    entries = hass.config_entries.async_entries(DOMAIN)
    minutes = entries[0].options.get(CONF_JOB_TTL_MIN, DEFAULT_JOB_TTL_MIN) if entries else DEFAULT_JOB_TTL_MIN
    return int(minutes) * 60


def _purge(hass: HomeAssistant, jobs: dict[str, Job]) -> None:
    now, ttl = time.time(), _ttl(hass)
    for jid in [j.id for j in jobs.values() if j.finished and now - j.finished > ttl]:
        jobs.pop(jid, None)


def _speech(data: dict[str, Any]) -> str:
    return (((data.get("response") or {}).get("speech") or {}).get("plain") or {}).get("speech") or ""


async def _converse(hass, job, text, agent_id, language, conversation_id, prefer_local):
    ctx = Context(user_id=job.user_id)
    kept_cid = conversation_id
    data = None
    if prefer_local and agent_id != LOCAL_AGENT:
        # same order as an Assist pipeline: sentence triggers / local intents first, then the LLM agent
        local = (await conversation.async_converse(
            hass, text=text, conversation_id=None, context=ctx,
            language=language, agent_id=LOCAL_AGENT)).as_dict()
        if (local.get("response") or {}).get("response_type") in ("action_done", "query_answer"):
            data = local
    if data is None:
        result = await conversation.async_converse(
            hass, text=text, conversation_id=conversation_id, context=ctx,
            language=language, agent_id=agent_id)
        data = result.as_dict()
        kept_cid = data.get("conversation_id") or conversation_id
    job.text = _speech(data)
    job.response_type = (data.get("response") or {}).get("response_type")
    job.conversation_id = kept_cid


async def _run(hass, job, **kw) -> None:
    try:
        async with asyncio.timeout(JOB_TIMEOUT):
            await _converse(hass, job, **kw)
        job.status = "done"
    except asyncio.CancelledError:   # stopped from the card (or Home Assistant is shutting down)
        job.status = "cancelled"
        raise
    except Exception as err:  # noqa: BLE001 - report every failure to the card
        _LOGGER.debug("chat job %s failed", job.id, exc_info=True)
        job.status = "error"
        job.error = str(err) or type(err).__name__
    finally:
        _finish(job)


def _finish(job: Job) -> None:
    job.finished = time.time()
    listeners, job.listeners = job.listeners, []
    for cb in listeners:
        try:
            cb(job.payload())
        except Exception:
            _LOGGER.debug("Could not notify chat listener", exc_info=True)


@websocket_api.websocket_command({
    vol.Required("type"): "chat_assistant/send",
    vol.Required("text"): vol.All(str, vol.Length(min=1, max=8000)),
    vol.Optional("pipeline"): vol.Any(str, None),
    vol.Optional("agent_id"): vol.Any(str, None),
    vol.Optional("conversation_id"): vol.Any(str, None),
    vol.Optional("language"): vol.Any(str, None),
})
@websocket_api.async_response
async def ws_send(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    jobs = _jobs(hass)
    _purge(hass, jobs)
    uid = connection.user.id
    if sum(1 for j in jobs.values() if j.user_id == uid and j.status == "running") >= MAX_RUNNING:
        connection.send_error(msg["id"], "too_many", "Too many chats are still running")
        return
    agent_id, language, prefer_local = msg.get("agent_id"), msg.get("language"), False
    if not agent_id:
        from homeassistant.components.assist_pipeline import async_get_pipeline
        try:
            pipeline = async_get_pipeline(hass, msg.get("pipeline"))
            if asyncio.iscoroutine(pipeline):
                pipeline = await pipeline
        except Exception as err:  # noqa: BLE001
            connection.send_error(msg["id"], "no_pipeline", str(err))
            return
        agent_id = pipeline.conversation_engine
        conv_lang = pipeline.conversation_language
        language = language or (pipeline.language if conv_lang in (None, "*") else conv_lang)
        prefer_local = bool(getattr(pipeline, "prefer_local_intents", False))
    job = Job(id=uuid.uuid4().hex, user_id=uid)
    jobs[job.id] = job
    job.task = hass.async_create_background_task(
        _run(hass, job, text=msg["text"], agent_id=agent_id, language=language,
             conversation_id=msg.get("conversation_id"), prefer_local=prefer_local),
        f"{DOMAIN} job {job.id}",
    )
    # A task cancelled before its first turn never enters _run's finally block.
    def cancelled(task):
        if task.cancelled() and job.status == "running":
            job.status = "cancelled"
            _finish(job)

    job.task.add_done_callback(cancelled)
    connection.send_result(msg["id"], {"job_id": job.id})


@websocket_api.websocket_command({
    vol.Required("type"): "chat_assistant/job",
    vol.Required("job_id"): str,
})
@callback
def ws_job(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    jobs = _jobs(hass)
    _purge(hass, jobs)
    job = jobs.get(msg["job_id"])
    if job is None or job.user_id != connection.user.id:
        connection.send_error(msg["id"], "not_found", "Job not found")
        return
    connection.send_result(msg["id"])
    if job.status != "running":
        connection.send_event(msg["id"], job.payload())
        return
    msg_id = msg["id"]

    def _cb(payload: dict[str, Any]) -> None:
        connection.send_event(msg_id, payload)

    job.listeners.append(_cb)
    connection.subscriptions[msg_id] = lambda: job.listeners.remove(_cb) if _cb in job.listeners else None


@websocket_api.websocket_command({
    vol.Required("type"): "chat_assistant/cancel",
    vol.Required("job_id"): str,
})
@callback
def ws_cancel(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    job = _jobs(hass).get(msg["job_id"])
    if job is None or job.user_id != connection.user.id:
        connection.send_error(msg["id"], "not_found", "Job not found")
        return
    if job.status == "running" and job.task is not None:
        job.task.cancel()
    connection.send_result(msg["id"])


@websocket_api.websocket_command({vol.Required("type"): "chat_assistant/config"})
@callback
def ws_config(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Frontend settings: should the card replace the stock Assist dialog (button and `a` shortcut)?"""
    entries = hass.config_entries.async_entries(DOMAIN)
    opts = entries[0].options if entries else {}
    connection.send_result(msg["id"], {
        "replace_assist": bool(opts.get(CONF_REPLACE_ASSIST, False)),
        "assist_target": opts.get(CONF_ASSIST_TARGET, "") or "",
    })


@callback
@websocket_api.websocket_command({
    vol.Required("type"): "chat_assistant/save",
    vol.Required("key"): vol.All(str, vol.Length(min=1, max=200)),
    vol.Required("before"): vol.Any(dict, None),
    vol.Required("value"): dict,
})
@websocket_api.async_response
async def ws_save(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Compare and save one user's chat history without a read/write race."""
    from homeassistant.components.frontend.storage import async_user_store

    locks = hass.data.setdefault(f"{DOMAIN}_save_locks", {})
    user_id = connection.user.id
    async with locks.setdefault(user_id, asyncio.Lock()):
        store = await async_user_store(hass, user_id)
        current = store.data.get(msg["key"])
        if not isinstance(current, dict) or current.get("v") != 1:
            current = None
        if current != msg["before"]:
            connection.send_result(msg["id"], {"saved": False, "value": current})
            return
        await store.async_set_item(msg["key"], msg["value"])
    connection.send_result(msg["id"], {"saved": True})


def async_register_commands(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_save)
    websocket_api.async_register_command(hass, ws_send)
    websocket_api.async_register_command(hass, ws_job)
    websocket_api.async_register_command(hass, ws_cancel)
    websocket_api.async_register_command(hass, ws_config)
