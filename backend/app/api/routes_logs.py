from fastapi import APIRouter, Depends, Query

from ..auth import require_auth
from ..runtime import Runtime
from .deps import runtime

router = APIRouter(prefix="/api", dependencies=[Depends(require_auth)])


@router.get("/logs")
async def logs(limit: int = Query(50, ge=1, le=500), rt: Runtime = Depends(runtime)) -> list[dict]:
    return rt.db.recent_actions(limit)


@router.get("/history")
async def history(
    limit: int = Query(100, ge=1, le=500),
    source: str | None = None,
    rt: Runtime = Depends(runtime),
) -> list[dict]:
    return rt.db.transcript(limit, source)
