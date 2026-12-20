from fastapi import HTTPException, Request

from ..runtime import Runtime


def runtime(request: Request) -> Runtime:
    return request.app.state.rt


def ready(request: Request) -> Runtime:
    rt = runtime(request)
    if rt.agent is None or rt.ha is None:
        raise HTTPException(503, "conclua a configuração inicial primeiro")
    return rt
