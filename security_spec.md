# LineCheck Tech Advisory — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Per-User Checklist Isolation**: Every document in `/checklists/{checklistId}` MUST carry `ownerId == request.auth.uid`, require `request.auth.token.email_verified == true`, cap `items.size() <= 50`, and forbid modifying `ownerId` or `createdAt` after creation.
2. **Founder-Only Operations Vault**: All operational collections (`/clients`, `/churchProfiles`, `/saasEntries`, `/milestones`, `/syncNotes`, `/fridayExceptions`, `/referrals`, `/portfolioRecords`, `/meta`, `/admins`) MUST reject all reads and writes from unauthenticated users, unverified emails, and any signed-in user who is not the verified Founder (`joshua1and9@gmail.com` with `email_verified == true` or listed in `/admins/{uid}`).
3. **Public Privacy Isolation**: `/publicPortfolio/{studyId}` contains ONLY privacy-sanitized fields (`displayLabel`, never raw unreleased `actualChurchName` or `referralSource`), is publicly readable ONLY when `resource.data.publishedOnWeb == true`, and writable ONLY by the Founder.
4. **Write-Only Public Intake (Zero Scraping)**: `/triageInquiries/{inquiryId}` and `/releaseAuthorizations/{releaseId}` permit validated `create` operations with strict key allowlists, string length bounds, and server timestamps (`createdAt == request.time`), while strictly restricting `get`, `list`, `update`, and `delete` to the Founder.
5. **Path & Temporal Integrity**: Every single-document operation (`get`, `create`, `update`, `delete`) validates `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars). Every `create` enforces `createdAt == request.time`; every `update` enforces `updatedAt == request.time` and preserves immutable `createdAt`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)

| # | Attack Vector | Target Path & Operation | Malicious Payload / Context | Rule Gate Blocking It |
|---|---------------|-------------------------|-----------------------------|-----------------------|
| 1 | **Identity Spoofing** | `POST /checklists/chk-spoof` | Signed-in user `uid-A` sets `{ "ownerId": "uid-B", ... }` | `isValidChecklist(incoming())` checks `data.ownerId == request.auth.uid` |
| 2 | **Cross-User Checklist Read** | `GET /checklists/chk-userB` | Signed-in user `uid-A` attempts to read `uid-B`'s list | `existing().ownerId == request.auth.uid` |
| 3 | **Query Scraping (List)** | `LIST /checklists` (unfiltered) | Signed-in user `uid-A` queries without `where('ownerId', '==', uid-A)` | `allow list: if isVerifiedUser() && resource.data.ownerId == request.auth.uid` |
| 4 | **Shadow Field Injection** | `POST /checklists/chk-ghost` | Valid checklist + `"isAdmin": true` ghost field | `data.keys().hasOnly([...])` rejects unknown keys |
| 5 | **Owner Transfer on Update** | `PATCH /checklists/chk-userA` | Owner attempts to change `ownerId` or `createdAt` | `affectedKeys().hasOnly([...])` + `incoming().ownerId == existing().ownerId` |
| 6 | **Value Poisoning on Update** | `PATCH /checklists/chk-userA` | Owner sets `title` to 5,000-character string or boolean | `isValidChecklist(incoming())` wraps entire `allow update` |
| 7 | **Array Exhaustion (DoW)** | `POST /checklists/chk-huge` | `items` array with 51+ entries or non-map first element | `data.items is list && data.items.size() <= 50 && (data.items.size() == 0 \|\| data.items[0] is map)` |
| 8 | **Email Spoofing (Unverified)** | `LIST /clients` | Auth token `{ email: "joshua1and9@gmail.com", email_verified: false }` | `isFounder()` strictly mandates `request.auth.token.email_verified == true` |
| 9 | **Self-Assigned Admin Escalation** | `PUT /admins/uid-attacker` | Signed-in non-founder writes `{ role: "founder", email: "..." }` | `/admins/{uid}` write strictly requires existing `isFounder()` |
| 10 | **PII Scraping (Public Intake)** | `LIST /triageInquiries` & `GET /churchProfiles/LC-001` | Signed-in non-founder attempts to read pastor emails or church VLANs | `allow get, list: if isFounder()` |
| 11 | **ID Poisoning** | `PUT /triageInquiries/../../admins` or 500-char ID | Oversized or non-alphanumeric document ID | `isValidId(inquiryId)` regex + `<= 128` length guard |
| 12 | **Timestamp Forgery** | `POST /triageInquiries/inq-1` | Client sends past timestamp `createdAt: "2020-01-01"` instead of `serverTimestamp()` | `incoming().createdAt == request.time` |
