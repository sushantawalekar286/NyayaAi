# AI Cost and Quota Notes

## Verified cost posture

- No paid billing was activated, no budget was raised, and no provider/model change was made during this work.
- One live Gemini embedding request was verified previously in this investigation. Generation attempts returned quota/deadline/temporary-unavailable errors; those failures were not bypassed.
- Qdrant is configured to a local endpoint and was unreachable. No hosted Qdrant usage or cost was verified.
- The available evidence does not include Google Cloud billing exports, project quota counters, invoice data, or current provider pricing. Therefore an exact monthly amount cannot be responsibly calculated.

## Cost and quota controls

- API-key configuration is not proof of free usage or zero billing. Check the owning Google project’s billing and quota dashboards before estimating or enabling production traffic.
- HTTP 429 `RESOURCE_EXHAUSTED` was previously reported as free-tier daily quota exhaustion. The later HTTP 504 and 503 responses are availability/deadline failures, not proof of a quota increase or new cost.
- Quota/client embedding failures stop without retry loops; transient errors have bounded retries. RAG retries at most once for a transient 503 and does not retry quota exhaustion.
- Batch embedding currently makes individual provider requests. Keep corpus re-embedding disabled until compatibility, cost, and migration plans are approved.
- Maintain the current budget constraint; do not activate paid billing, increase quotas, or silently switch model/provider.

**Monthly impact:** Exact spend and remaining free quota are unverified. No paid-service change occurred. Actual usage/cost should be read from the provider console, not inferred from code or test results.
