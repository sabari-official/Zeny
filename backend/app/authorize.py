"""Deprecated standalone OAuth entry point.

Account authorization and mail import must go through the desktop API so the
stable local profile, explicit import consent, job state and ownership checks
are applied consistently.
"""


def main() -> None:
    raise SystemExit(
        "Standalone OAuth is disabled. Start the desktop app, connect the Gmail "
        "account there, then explicitly choose Import."
    )


if __name__ == "__main__":
    main()
