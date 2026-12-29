# Evaluation

## 1. Make the predictions

```powershell
.\start.cmd evaluate path\to\cases.csv
```

The CSV file is UTF-8 with these columns: `id`, `room`, `item`, `age_at_move_in`, `move_in_rating`, `move_in_note`, `move_out_rating`, `move_out_note`. Other columns are never sent. The whole file is checked before the first request.

Every case goes through the same service, prompts, two readings and checks as the app. The command writes to this folder, or to a folder named after the CSV file in the command.

- `predictions_ai.json`: one record for each id.
- `predictions_ai.meta.json`: the model, effort, prompt version, date, commit, and the name and SHA-256 of the case file.

| Field | Value |
| --- | --- |
| `id` | The id from the CSV file, as text. |
| `task` | `label` for a lower rating, `new_problem` for an equal rating. |
| `prediction` | `normal wear`, `damage`, `maintenance`, `new problem` or `no change`. `null` without a suggestion. |
| `status` | `ok` when both readings agree and pass the checks. Otherwise `no_suggestion`. |
| `reason` | The first reading's reason. When the readings differ, both readings in full. |
| `evidence` | A list of the exact words the first reading relied on. Empty without a suggestion. |
| `rejected_attempts` | A list of `{ raw_output, check }`. Empty when nothing was rejected. |

Two readings that both find a new problem but give it different labels do not agree. The app treats them the same way.

If the service fails, the run stops with an error and writes no predictions. Each case is printed and saved to `predictions_ai.unfinished.json` as soon as it is answered, so after a failure or a sudden stop the same command continues with the rest. Finished predictions are never replaced: move them away before a new run.

The `predictions_ai.json` in this folder holds two runs, because the scorer reads one file. `C01` to `C30` are the new cases, run once with this command (`predictions_ai.meta.json`). `O2` to `O25` are the official items, answered live in the app earlier that day (`predictions_official.json` and its `.meta.json`). The tag `eval-run` marks both, unjoined, before any label was opened.

## 2. Score them

The scorer writes `results.json` in this folder. The Evaluation page reads it each time it is opened:

```json
{
  "run_date": "date and time of the run",
  "model": "model id",
  "groups": [
    {
      "group": "name of the group",
      "cases": 0,
      "ai": { "correct": 0, "wrong": 0, "sent_to_person": 0 },
      "keyword_rules": { "correct": 0, "wrong": 0, "sent_to_person": 0 }
    }
  ],
  "sent_to_person": [{ "id": "any fields" }],
  "disagreements": [{ "id": "any fields" }]
}
```

The count names are free: the page shows a column for each one. For the two lists, the page shows every field of every case.
