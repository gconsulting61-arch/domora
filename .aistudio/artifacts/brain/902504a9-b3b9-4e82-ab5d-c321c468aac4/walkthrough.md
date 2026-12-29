# Security Summary

**Reviewed Files**: 58 source/config files across `src/`, `server.ts`, `firestore.rules`, `storage.rules`, `package.json`, `public/sw.js` (plus 411 packages checked with `bun audit` — 0 vulnerabilities found).
**Issues Resolved**: 9

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Tenant isolation on profile creation | `firestore.rules` | 285 | Self-registration allowed creating a `company_admin` profile without requiring an empty `companyId`. | High | Fixed | Enforced `incoming().companyId == ''` for non-bootstrap sign-ups; binding to a company now happens only by creating an owned company or accepting a matching invitation. |
| Self-binding unit memberships | `firestore.rules` | 1456 | Any verified user could create an active `memberships` record for an arbitrary `companyId` and `unitId`. | High | Fixed | Restricted self-created memberships to users whose profile `acceptedInviteId` references an invitation matching their email, `companyId`, and `unitId`. |
| Unauthenticated AI endpoints | `server.ts` & `src/modules/analytics/AnalyticsAIModule.tsx` | 113–285 | `/api/ai/executive-briefing`, `/api/ai/ask`, and `/api/ai/draft` accepted unauthenticated requests without rate limiting and reflected raw error text. | High | Fixed | Added Firebase ID token verification via Identity Toolkit, per-user in-memory rate limiting (30 req/min), safe 500 error messages, and attached `Authorization: Bearer` tokens from the client. |
| Cross-tenant notification creation | `firestore.rules` | 1673 | Any company member could create notifications targeted at a `recipientUid` outside their company. | Medium | Fixed | Verified that `recipientUid` is either the caller or belongs to `incoming().companyId`. |
| Public lead validation gaps | `firestore.rules` | 1718 | Public `commercial_leads` creation lacked field allowlists, length limits, and server timestamp checks. | Medium | Fixed | Enforced `hasOnly(...)`, value/length bounds, plan/mode allowlists, and `createdAt == request.time`. |
| Ledger overpayment mismatch | `src/services/portalService.ts` | 432 | Approving a proof larger than the remaining charge balance capped `charge.paidAmount` while recording the full amount in `payments` and `treasury_transactions`. | Medium | Fixed | Rejected approval atomically when `proof.amount > remaining + 0.01`. |
| Resident requests silent empty list | `src/portal/ResidentPortalRouter.tsx` | 171 | Queried `resident_requests` by `companyId`, which rules deny for residents, silently returning `[]`. | Medium | Fixed | Changed query filter to `where('createdBy', '==', profile.uid)`. |
| Resident vehicles & family invites blocked | `firestore.rules` & `src/portal/ResidentPortalRouter.tsx` | 462, 1068 | Owners/tenants could not create family invitations, and residents could not list or register their own vehicles. | Medium | Fixed | Allowed residents to manage their own `vehicles` (`createdBy == request.auth.uid`) and allowed `owner`/`tenant` roles to issue pending `resident` invites tied to their unit. |
| SaaS list rule mismatch | `firestore.rules` | 1696, 1709 | `condo_manager` could `get` SaaS invoices/requests but was blocked from `list`. | Low | Fixed | Aligned `list` rules with `canManageCompany` (`['company_admin', 'condo_manager']`). |
| Storage email verification | `storage.rules` | 10 | Allowed any signed-in account regardless of email verification. | Medium | Needs Follow-Up | Added `email_verified == true`. Full per-tenant Storage path isolation still needs Auth custom claims or a signed-URL backend proxy because Firestore rules in this project use a named database rather than `(default)`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts` | `GEMINI_API_KEY` stays strictly server-side (`process.env`), validated before calling `@google/genai`, and never exposed in client bundles. |
| Dependencies | `bun.lock` | `bun audit` verified 411 packages with zero reported vulnerabilities. |
| Safe Rendering | `src/` | Zero instances of `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, or `new Function`. |
| Offline Caching | `public/sw.js` | Skips external Firebase, Auth, Storage, and `/api/` requests so private financial and QR data is never cached. |
| Input Validation | `server.ts` | All AI endpoints validate payloads strictly with `zod` schemas. |

## PoC Verification

### Cross-Tenant Profile Creation Attempt
#### Summary
| Field | Value |
|---|---|
| Issue Type | Tenant isolation bypass on user profile creation |
| Impact | High |
| Affected File | `firestore.rules:285` |
| Test Scenario | A newly registered verified account submits `setDoc(users/{uid}, { role: 'company_admin', companyId: 'victim_co', status: 'active', ... })`. |

#### How It Was Fixed
Required `incoming().companyId == ''` on all non-bootstrap user profile creates.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Verified user sends create request on `/users/{uid}` with non-empty `companyId`. | Reaches `allow create` at `firestore.rules:275`. |
| 2 | `isBootstrappedSuperAdmin()` evaluates to `false`; second branch evaluates `incoming().companyId == ''` at line 285. | Evaluates to `false`. |
| 3 | Firestore rejects the write before storing the document. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Newly registered users can no longer attach themselves to another company at sign-up.

### Unauthenticated Request to AI Briefing Route
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing authentication on backend API route |
| Impact | High |
| Affected File | `server.ts:113` |
| Test Scenario | Anonymous `POST /api/ai/executive-briefing` without an `Authorization: Bearer <idToken>` header. |

#### How It Was Fixed
Added `requireFirebaseAuth` middleware validating Firebase ID tokens via Identity Toolkit and enforcing a per-user 30 req/min rate limit.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives at `POST /api/ai/executive-briefing`. | Enters `requireFirebaseAuth` at `server.ts:49`. |
| 2 | Missing or malformed `Authorization: Bearer` header detected at `server.ts:51`. | Returns HTTP `401` JSON error without calling Gemini. |
| 3 | Final result | **Handled Safely** |

#### Conclusion
**Fix Verified** - Unauthenticated callers can no longer consume backend AI quota.

### Arbitrary Unit Membership Creation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken access control on membership binding |
| Impact | High |
| Affected File | `firestore.rules:1456` |
| Test Scenario | A resident attempts to create `/memberships/mem_evil` pointing to another company's `companyId` and `unitId`. |

#### How It Was Fixed
Cross-checked `belongsToCompany(incoming().companyId)` and verified that `currentUserData().acceptedInviteId` references an invitation matching the user's email, `companyId`, and `unitId`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Attacker submits create on `/memberships/mem_evil`. | Reaches `allow create` at `firestore.rules:1456`. |
| 2 | `belongsToCompany` and `acceptedInviteId` invitation cross-check run against Firestore. | Evaluates to `false`. |
| 3 | Write rejected before document creation. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Users can only bind unit memberships granted by an actual matching invitation.
