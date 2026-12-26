"""Model providers, token keys, rate limits and retry times without any network."""

import json
import time
import uuid
from collections.abc import Callable

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from orgrag.core.auth import KEY_CACHE_SECONDS, TokenVerifier
from orgrag.core.config import Settings
from orgrag.core.errors import AppError
from orgrag.core.ratelimit import RateLimiter
from orgrag.generation.llm import LanguageModel, ModelError, OllamaModel, OpenAICompatibleModel
from orgrag.worker import MAX_DELAY_SECONDS, MAX_INVITE_ATTEMPTS, retry_delay

OLLAMA = [{"message": {"content": "Hel"}}, {"message": {"content": "lo"}}, {"done": True}]
OPENAI = [{"choices": [{"delta": {"content": "Hel"}}]}, {"choices": [{"delta": {"content": "lo"}}]}]


def serving(body: str) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(200, text=body)))


def lines(parts: list[dict[str, object]]) -> str:
    return "".join(json.dumps(part) + "\n" for part in parts)


def data(parts: list[dict[str, object]], end: str = "data: [DONE]\n\n") -> str:
    return "".join(f"data: {json.dumps(part)}\n\n" for part in parts) + end


async def read(model: LanguageModel) -> str:
    return "".join([part async for part in model.stream([], 10)])


@pytest.mark.parametrize(
    ("model", "body"),
    [
        (OllamaModel, lines(OLLAMA)),
        (OpenAICompatibleModel, data(OPENAI)),
        (OpenAICompatibleModel, data([*OPENAI, {"choices": [{"delta": {}, "finish_reason": "stop"}]}], "")),
    ],
)
async def test_providers_return_the_whole_reply(model: Callable[..., LanguageModel], body: str) -> None:
    assert await read(model(Settings(), serving(body))) == "Hello"


@pytest.mark.parametrize(
    ("model", "body"),
    [
        (OllamaModel, lines([OLLAMA[0], {"error": "out of memory"}])),
        (OllamaModel, lines(OLLAMA[:2])),
        (OpenAICompatibleModel, data([OPENAI[0], {"error": {"message": "overloaded"}}])),
        (OpenAICompatibleModel, data(OPENAI, "")),
    ],
)
async def test_a_broken_reply_is_an_error(model: Callable[..., LanguageModel], body: str) -> None:
    with pytest.raises(ModelError):
        await read(model(Settings(), serving(body)))


def test_the_rate_limit_refills_over_a_minute() -> None:
    now = [0.0]
    limiter = RateLimiter(2, clock=lambda: now[0])
    limiter.check("ada")
    limiter.check("ada")
    with pytest.raises(AppError) as refused:
        limiter.check("ada")
    assert refused.value.status == 429
    limiter.check("bob")
    now[0] = 30.0
    limiter.check("ada")
    with pytest.raises(AppError):
        limiter.check("ada")


def test_retries_wait_longer_each_time() -> None:
    delays = [retry_delay(attempt) for attempt in range(1, MAX_INVITE_ATTEMPTS)]
    assert delays[:3] == [10, 40, 160]
    assert delays == sorted(delays)
    assert max(delays) == MAX_DELAY_SECONDS


async def test_known_keys_survive_an_outage_of_the_account_service(monkeypatch: pytest.MonkeyPatch) -> None:
    key = ec.generate_private_key(ec.SECP256R1())
    public = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(key.public_key())) | {"kid": "k1", "alg": "ES256"}
    available = [False]

    def respond(_: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"keys": [public]}) if available[0] else httpx.Response(502)

    settings = Settings()
    subject = uuid.uuid4()
    claims = {
        "sub": str(subject), "aud": settings.auth_audience, "iss": settings.auth_issuer, "exp": time.time() + 9999,
    }  # fmt: skip
    token = jwt.encode(claims, key, algorithm="ES256", headers={"kid": "k1"})
    verifier = TokenVerifier(settings, httpx.AsyncClient(transport=httpx.MockTransport(respond)))
    with pytest.raises(AppError) as unavailable:
        await verifier.verify(token)
    assert unavailable.value.status == 503
    available[0] = True
    assert await verifier.verify(token) == subject
    available[0] = False
    later = time.monotonic() + KEY_CACHE_SECONDS + 1
    monkeypatch.setattr("orgrag.core.auth.time.monotonic", lambda: later)
    assert await verifier.verify(token) == subject
