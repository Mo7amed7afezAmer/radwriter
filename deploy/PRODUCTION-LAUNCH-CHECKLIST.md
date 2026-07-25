# Production launch checklist

Do not launch RadScribe with real clinical data until every item below has an
identified owner and recorded evidence.

1. Run the one-time `bootstrap` Compose job with unique `ADMIN_EMAIL` and a
   strong `ADMIN_PASSWORD`; sign in and rotate that password immediately.
2. Keep `ALLOW_REGISTRATION=false` until an account approval, identity
   verification, and support process is approved.
3. Set distinct 32+ character JWT secrets and `CREDENTIALS_KEY`; store them in
   a managed secret store, rotate them according to policy, and restrict access.
4. Deploy under HTTPS with a real domain, verify HSTS/CSP headers, and confirm
   MySQL has no public network path.
5. Configure encrypted offsite database backups, backup-success/failure
   alerting, retention, and a documented RPO/RTO. Complete and record a
   restore drill into an isolated environment.
6. Configure centralized structured-log retention, uptime/readiness checks,
   alert routing, and an incident-response owner. Do not put PHI in log
   queries, tickets, or alerts.
7. Obtain legal/privacy approval, a risk assessment, and required provider
   agreements. If AI will receive audio or report text, set
   `AI_PHI_APPROVED=true` only after the exact provider, account, region, model
   and data-use terms are approved; otherwise leave AI disabled.
8. Perform clinical validation with radiologists: patient identity selection,
   report signing, final-report retrieval, correction/addendum policy,
   downtime workflow, and user training.
9. External integrations are intentionally disabled. Before enabling one,
   implement and independently validate its FHIR/HL7/DICOM/webhook adapter,
   credential rotation, TLS, patient matching, acknowledgement/retry/dead
   letter behavior, audit trail, monitoring, and rollback plan in non-prod.
10. Run the automated test suite, vulnerability scan, and a manual desktop and
    mobile accessibility regression before each release. Pin and update the
    frontend dependency chain when a production advisory is published.
