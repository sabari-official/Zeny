# Performance and Capacity Requirements

## 1. Establish targets empirically

Do not invent performance guarantees without measurements. Before release, declare reference hardware and set measurable targets for:
- app startup and first usable screen,
- inbox list render and pagination,
- search latency at representative dataset sizes,
- assistant response latency for each supported model/hardware class,
- sync throughput subject to Gmail quota,
- memory and disk footprint,
- cancellation responsiveness,
- backup/restore duration.

## 2. UI responsiveness

- Long operations run in backend jobs, never on the UI thread.
- Virtualize large email lists.
- Paginate thread/message history and search results.
- Avoid sending entire mailbox data to the frontend.
- Cache only appropriate metadata and invalidate after relevant mutations.
- Use loading skeletons sparingly and maintain accessible state announcements.

## 3. Storage and model footprint

- Show database and attachment storage estimates where feasible.
- Model downloads are user-initiated; disclose approximate download/storage size when available.
- Use a single embedding model initially unless requirements justify multiple models.
- Track embedding model version and vector dimension.
- Avoid duplicate body/attachment storage.
- Provide storage diagnostics and retention/export controls.

## 4. Concurrency

- Limit concurrent model requests based on hardware and provider capabilities.
- Avoid unbounded thread/process creation.
- Prevent duplicate jobs with idempotency keys and job-scope uniqueness.
- Respect provider quotas and local model memory limits.
- Keep database transactions short; do not hold locks during model inference.
