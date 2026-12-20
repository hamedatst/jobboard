"""HTTP forwarding of public API requests to the business services."""

import logging
from collections.abc import Mapping

import httpx
from fastapi import Request, Response, status
from fastapi.responses import JSONResponse

logger = logging.getLogger(__name__)

HOP_BY_HOP_HEADERS = frozenset(
    {
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "te",
        "trailer",
        "trailers",
        "transfer-encoding",
        "upgrade",
    }
)
EXCLUDED_REQUEST_HEADERS = HOP_BY_HOP_HEADERS | {"host", "content-length", "x-forwarded-for"}
# The body is re-encoded by the gateway, so length/encoding headers are recomputed.
EXCLUDED_RESPONSE_HEADERS = HOP_BY_HOP_HEADERS | {"content-length", "content-encoding"}


class ReverseProxy:
    def __init__(self, client: httpx.AsyncClient, service_urls: Mapping[str, str]) -> None:
        self._client = client
        self._service_urls = service_urls

    async def forward(self, request: Request, service: str) -> Response:
        upstream_request = self._client.build_request(
            request.method,
            self._target_url(request, service),
            headers=self._forward_headers(request),
            content=await request.body(),
        )
        try:
            upstream = await self._client.send(upstream_request)
        except httpx.TimeoutException:
            logger.warning(
                "Timeout forwarding %s %s to %s", request.method, request.url.path, service
            )
            return _error(status.HTTP_504_GATEWAY_TIMEOUT, "The service did not respond in time.")
        except httpx.TransportError:
            logger.warning("Service %s unreachable for %s", service, request.url.path)
            return _error(
                status.HTTP_503_SERVICE_UNAVAILABLE, "The service is temporarily unavailable."
            )

        response = Response(content=upstream.content, status_code=upstream.status_code)
        for name, value in upstream.headers.multi_items():
            if name.lower() in EXCLUDED_RESPONSE_HEADERS:
                continue
            if name.lower() == "location":
                value = self._public_location(value, service)
            response.headers.append(name, value)
        return response

    def _public_location(self, location: str, service: str) -> str:
        """Turn redirects to the internal service address into paths relative to the client's
        origin, so internal hostnames are never exposed (like nginx ``proxy_redirect``)."""
        base_url = self._service_urls[service]
        if location == base_url or location.startswith(f"{base_url}/"):
            return location[len(base_url) :] or "/"
        return location

    def _target_url(self, request: Request, service: str) -> httpx.URL:
        raw_path: bytes = request.scope.get("raw_path") or request.url.path.encode()
        query: bytes = request.scope.get("query_string", b"")
        target = raw_path + (b"?" + query if query else b"")
        return httpx.URL(self._service_urls[service]).copy_with(raw_path=target)

    @staticmethod
    def _forward_headers(request: Request) -> list[tuple[str, str]]:
        headers = [
            (name, value)
            for name, value in request.headers.items()
            if name.lower() not in EXCLUDED_REQUEST_HEADERS
        ]
        client_host = request.client.host if request.client else None
        forwarded_for = request.headers.get("x-forwarded-for")
        if client_host:
            forwarded_for = f"{forwarded_for}, {client_host}" if forwarded_for else client_host
        if forwarded_for:
            headers.append(("x-forwarded-for", forwarded_for))
        if "x-forwarded-proto" not in request.headers:
            headers.append(("x-forwarded-proto", request.url.scheme))
        return headers


def _error(status_code: int, detail: str) -> JSONResponse:
    return JSONResponse({"detail": detail}, status_code=status_code)
