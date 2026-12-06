"""Server entry point setting WindowsSelectorEventLoopPolicy on Windows for async psycopg."""

import asyncio
import sys

import uvicorn
import uvicorn.loops.asyncio


def patch_windows_loop() -> None:
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
        uvicorn.loops.asyncio.asyncio_loop_factory = lambda use_subprocess=False: asyncio.SelectorEventLoop


def main() -> None:
    patch_windows_loop()

    uvicorn.run(
        "backend.app.main:app",
        host="127.0.0.1",
        port=8765,
        loop="asyncio",
        reload=False,
    )


if __name__ == "__main__":
    main()
