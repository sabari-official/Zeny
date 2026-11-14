"""
Automated Smoke Test for Compiled Zeny Backend Sidecar Binary (aura_backend.exe)
Spawns the compiled binary as a Tauri sidecar subprocess, feeds initial handshake JSON via stdin,
validates startup, performs HMAC challenge-response loopback verification, and tears down cleanly.
"""

import hashlib
import hmac
import json
import os
import subprocess
import sys
import time
import urllib.request
import secrets
from pathlib import Path
import uuid

def run_smoke_test() -> bool:
    exe_path = Path("D:/Gmail_AI_Agent_Production_Docs/src-tauri/target/release/aura_backend.exe")
    if not exe_path.exists():
        print(f"[ERROR] Sidecar binary not found at {exe_path}")
        return False

    port = 50259
    session_secret = secrets.token_hex(32)
    profile_id = str(uuid.uuid4())
    temp_dir = Path("D:/temp/zeny_smoke_test")
    temp_dir.mkdir(parents=True, exist_ok=True)

    env = os.environ.copy()
    env["LOCAL_API_HOST"] = "127.0.0.1"
    env["LOCAL_API_PORT"] = str(port)
    env["TEMP"] = "D:\\temp"
    env["TMP"] = "D:\\temp"

    handshake_payload = {
        "port": port,
        "session_secret": session_secret,
        "profile_id": profile_id,
    }

    print(f"[SMOKE] Spawning {exe_path} on port {port}...")
    proc = subprocess.Popen(
        [str(exe_path), "--tauri-sidecar"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        env=env,
        text=True,
    )

    try:
        proc.stdin.write(json.dumps(handshake_payload) + "\n")
        proc.stdin.flush()
        print("[SMOKE] Delivered startup handshake JSON via stdin.")

        # Poll health endpoint
        url = f"http://127.0.0.1:{port}/api/v1/health"
        challenge_nonce = secrets.token_hex(32)
        expected_proof = hmac.new(
            session_secret.encode("utf-8"),
            challenge_nonce.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

        headers = {
            "Host": f"127.0.0.1:{port}",
            "X-Startup-Challenge": challenge_nonce,
        }

        connected = False
        for attempt in range(25):
            time.sleep(0.5)
            if proc.poll() is not None:
                stdout, stderr = proc.communicate(timeout=2)
                print(f"[ERROR] Process terminated prematurely with return code {proc.returncode}")
                print(f"STDOUT: {stdout[:500]}")
                print(f"STDERR: {stderr[:500]}")
                return False
            try:
                req = urllib.request.Request(url, headers=headers)
                with urllib.request.urlopen(req, timeout=2.0) as resp:
                    status = resp.status
                    body = json.loads(resp.read().decode("utf-8"))
                    proof = resp.headers.get("X-Startup-Proof")
                    proof_matches = (proof == expected_proof)

                    print(f"[SMOKE SUCCESS] Connected! Status={status}, Proof_Match={proof_matches}, Response={body}")
                    if status == 200 and proof_matches:
                        connected = True
                        break
            except Exception:
                continue

        return connected

    finally:
        print("[SMOKE] Terminating test subprocess...")
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
        print("[SMOKE] Cleanup complete.")

if __name__ == "__main__":
    success = run_smoke_test()
    sys.exit(0 if success else 1)
