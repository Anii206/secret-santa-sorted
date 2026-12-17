---
name: secret-santa-rules
description: Rules for the Secret Santa draw, privacy and dropout handling. Use whenever writing or changing draw logic, API endpoints or data models.
---
# Secret Santa rules
- Nobody draws themselves or anyone on their off-limits list.
- If no valid draw exists, return a clear error. Never loop forever.
- Privacy: an API call may only return the assignment of the requesting participant. Never return the full assignment list, not even to the organizer.
- Dropout: remove the person, then re-assign only the affected people where possible. Never expose who had whom before.
- Every rule above must have a test.
