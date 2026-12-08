# purchase has moved

Repo: ddhcw/christwood-purchase-system

The Purchase Requisition app (MRN/PRN) lives in its own repo. This folder holds
only this marker and no code. It exists so the agent routine (Step 2a) can see that
the project moved and refuse work for it here, naming the new repo.

- Do not add code to `projects/purchase/`. A `clasp push` from a copy made here would overwrite the live script (id unchanged, `1w-V1fijdqj-...`).
- Work, issues and pull requests for purchase go to `ddhcw/christwood-purchase-system`.
- Moved on 2026-12-08. History is in the new repo (`git subtree split`). See also `projects/purchase-MOVED.md`.
